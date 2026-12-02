import { randomUUID } from 'node:crypto';
import { redact } from './redact.js';
import type { Config } from './types/config.js';
import type { TrackeurEvent, TrackeurEventInput } from './types/event.js';
import type { Plugin, PluginContext } from './types/plugin.js';
import type { Transport } from './types/transport.js';

export interface Trackeur {
  readonly config: Config;
  capture(input: TrackeurEventInput): void;
  flush(): Promise<void>;
  shutdown(): Promise<void>;
}

export function createTrackeur(config: Config = {}): Trackeur {
  const transport = config.transport;
  const plugins = config.plugins ?? [];
  const pending = new Set<Promise<void>>();
  let closed = false;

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

    track(dispatch(event, transport));
  }

  async function dispatch(
    event: TrackeurEvent,
    activeTransport: Transport,
  ): Promise<void> {
    let current = event;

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

    deliver(stamp(input));
  }

  async function flush(): Promise<void> {
    while (pending.size > 0) {
      await Promise.allSettled([...pending]);
    }
  }

  function shutdown(): Promise<void> {
    closed = true;
    return flush();
  }

  return { config, capture, flush, shutdown };
}

function stamp(input: TrackeurEventInput): TrackeurEvent {
  const id = randomUUID();
  const timestamp = new Date().toISOString();

  switch (input.kind) {
    case 'request':
      return { ...input, id, timestamp };
    case 'response':
      return { ...input, id, timestamp };
    case 'error':
      return { ...input, id, timestamp };
    case 'auth':
      return { ...input, id, timestamp };
    case 'security':
      return { ...input, id, timestamp };
  }
}
