import { randomUUID } from 'node:crypto';
import {
  createErrorDeduper,
  normalizeError,
  withErrorContext,
} from './error.js';
import { enrichPlugin } from './enrich.js';
import { redact } from './redact.js';
import { createGlobalScopeStorage, createScope } from './scope.js';
import type { Config } from './types/config.js';
import type {
  ErrorCaptureContext,
  TrackeurEvent,
  TrackeurEventInput,
  TrackeurUser,
} from './types/event.js';
import type { TrackeurScope } from './types/scope.js';
import { prepareUser } from './user-policy.js';
import type { Plugin, PluginContext } from './types/plugin.js';
import type { Transport } from './types/transport.js';

const UNHANDLED_FLUSH_TIMEOUT_MS = 2000;

export interface Trackeur {
  readonly config: Config;
  capture(input: TrackeurEventInput): void;
  captureError(error: unknown, context?: ErrorCaptureContext): void;
  setUser(user: TrackeurUser | null): void;
  withScope<T>(fn: () => T): T;
  runWithScope<T>(fn: () => T): T;
  flush(): Promise<void>;
  shutdown(): Promise<void>;
}

export function createTrackeur(config: Config = {}): Trackeur {
  const transport = config.transport;
  const plugins = resolvePlugins(config);
  const pending = new Set<Promise<void>>();
  let chain: Promise<void> = Promise.resolve();
  const duplicateError = createErrorDeduper();
  const storage = config.scopeStorage ?? createGlobalScopeStorage();
  const rootScope = createScope();
  let closed = false;
  let crashing = false;

  const context: PluginContext = {
    config,
    emit(event) {
      deliver(event);
    },
  };

  for (const plugin of plugins) {
    runSetup(plugin);
  }

  function report(error: unknown): void {
    if (!config.onError) {
      console.warn(error);
      return;
    }

    try {
      config.onError(error);
    } catch (notifyError) {
      console.warn(notifyError);
    }
  }

  function track(task: Promise<void>): void {
    pending.add(task);
    void task.finally(() => {
      pending.delete(task);
    });
  }

  function runSetup(plugin: Plugin): void {
    if (!plugin.setup) {
      return;
    }

    try {
      const result = plugin.setup(context);
      if (result instanceof Promise) {
        track(result.then(() => undefined, report));
      }
    } catch (error) {
      report(error);
    }
  }

  function deliver(event: TrackeurEvent): void {
    if (closed || !transport) {
      return;
    }

    const activeTransport = transport;
    const task = chain.then(() => dispatch(event, activeTransport));
    chain = task.then(
      () => undefined,
      () => undefined,
    );
    track(task);
  }

  async function dispatch(
    event: TrackeurEvent,
    activeTransport: Transport,
  ): Promise<void> {
    let current = await applyUserPolicy(event);

    for (const plugin of plugins) {
      if (!plugin.beforeSend) {
        continue;
      }

      try {
        const next = await plugin.beforeSend(current);
        if (next === null) {
          return;
        }
        current = next;
      } catch (error) {
        report(error);
        return;
      }
    }

    try {
      await activeTransport.send(redact(current, config.redact));
    } catch (error) {
      report(error);
    }
  }

  function capture(input: TrackeurEventInput): void {
    if (closed || !transport) {
      return;
    }

    deliver(stamp(input, scopedUser()));
  }

  function setUser(user: TrackeurUser | null): void {
    activeScope().setUser(user);
  }

  function runWithScope<T>(fn: () => T): T {
    return storage.run(createScope(), fn);
  }

  function captureError(
    error: unknown,
    errorContext?: ErrorCaptureContext,
  ): void {
    if (closed || !transport) {
      return;
    }

    let data = normalizeError(error);
    if (duplicateError(data)) {
      return;
    }
    data = withErrorContext(data, errorContext);
    const explicit = errorContext?.user;
    capture({
      kind: 'error',
      data,
      ...(explicit !== undefined ? { user: explicit } : {}),
    });
  }

  async function flush(): Promise<void> {
    while (pending.size > 0) {
      await Promise.allSettled([...pending]);
    }
  }

  function flushWithin(timeoutMs: number): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        resolve();
      }, timeoutMs);
      flush().then(
        () => {
          clearTimeout(timer);
          resolve();
        },
        () => {
          clearTimeout(timer);
          resolve();
        },
      );
    });
  }

  function onUncaught(error: Error): void {
    void handleFatal(error);
  }

  function onRejection(reason: unknown): void {
    void handleFatal(reason);
  }

  function detachFatalHandlers(): void {
    process.removeListener('uncaughtException', onUncaught);
    process.removeListener('unhandledRejection', onRejection);
  }

  async function handleFatal(error: unknown): Promise<void> {
    if (closed || crashing) {
      return;
    }
    crashing = true;
    captureError(error);
    await flushWithin(UNHANDLED_FLUSH_TIMEOUT_MS);
    if (closed) {
      return;
    }
    detachFatalHandlers();
    const failure =
      error instanceof Error
        ? error
        : new Error(normalizeError(error).message ?? 'Error');
    setImmediate(() => {
      throw failure;
    });
  }

  function shutdown(): Promise<void> {
    closed = true;
    detachFatalHandlers();
    return flush();
  }

  if (config.captureUnhandled) {
    process.on('uncaughtException', onUncaught);
    process.on('unhandledRejection', onRejection);
  }

  function activeScope(): TrackeurScope {
    return storage.getStore() ?? rootScope;
  }

  function scopedUser(): TrackeurUser | null {
    const user = activeScope().getUser();
    return user === null ? null : { ...user };
  }

  async function applyUserPolicy(event: TrackeurEvent): Promise<TrackeurEvent> {
    if (event.user == null) {
      return omitUser(event);
    }

    return { ...event, user: await prepareUser(event.user, config.user) };
  }

  return {
    config,
    capture,
    captureError,
    setUser,
    withScope: runWithScope,
    runWithScope,
    flush,
    shutdown,
  };
}

function resolvePlugins(config: Config): readonly Plugin[] {
  const custom = config.plugins ?? [];
  const before = custom.filter((plugin) => plugin.stage !== 'after-enrich');
  const after = custom.filter((plugin) => plugin.stage === 'after-enrich');
  if (config.enrich?.enabled === false) {
    return [...before, ...after];
  }

  return [
    ...before,
    enrichPlugin({
      ...(config.enrich?.anonymizeIp === true ? { anonymizeIp: true } : {}),
    }),
    ...after,
  ];
}

function stamp(
  input: TrackeurEventInput,
  scoped: TrackeurUser | null,
): TrackeurEvent {
  const id = randomUUID();
  const timestamp = new Date().toISOString();
  const chosen = input.user === undefined ? scoped : input.user;
  const event = { ...input, id, timestamp };
  if (chosen === null || chosen === undefined) {
    return omitUser(event);
  }
  return { ...event, user: { ...chosen } };
}

function omitUser(event: TrackeurEvent): TrackeurEvent {
  if (event.user === undefined) {
    return event;
  }
  switch (event.kind) {
    case 'request':
      return strip(event);
    case 'response':
      return strip(event);
    case 'error':
      return strip(event);
    case 'auth':
      return strip(event);
    case 'security':
      return strip(event);
  }
}

function strip<T extends TrackeurEvent>(event: T): T {
  const { user, ...rest } = event;
  void user;
  return rest as T;
}
