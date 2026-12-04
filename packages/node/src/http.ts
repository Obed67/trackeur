import { randomUUID } from 'node:crypto';
import type {
  IncomingHttpHeaders,
  IncomingMessage,
  ServerResponse,
} from 'node:http';
import { performance } from 'node:perf_hooks';
import type {
  RequestEventData,
  ResponseEventData,
  Trackeur,
  TrackeurEventInput,
  TrackeurUser,
} from '@trackeur/core';
import { bindRequest, requestUser, storeUser } from './user.js';

const DEFAULT_IGNORE_PATHS: readonly (string | RegExp)[] = [
  '/health',
  '/favicon.ico',
];

const REQUEST_ID_HEADER = 'x-request-id';
const MAX_REQUEST_ID_LENGTH = 200;

export interface TrackeurMiddlewareOptions<
  TReq extends IncomingMessage = IncomingMessage,
> {
  readonly ignorePaths?: readonly (string | RegExp)[];
  readonly captureQuery?: boolean;
  readonly trustProxy?: boolean;
  readonly getUserId?: (req: TReq) => string | undefined;
  readonly getUser?: (
    req: TReq,
  ) => TrackeurUser | null | Promise<TrackeurUser | null>;
}

export type TrackeurMiddleware<TReq extends IncomingMessage = IncomingMessage> =
  (req: TReq, res: ServerResponse, next: (error?: unknown) => void) => void;

export type TrackeurHttpHandler = (
  req: IncomingMessage,
  res: ServerResponse,
) => void;

interface ResolvedOptions<TReq extends IncomingMessage> {
  readonly ignorePaths: readonly (string | RegExp)[];
  readonly captureQuery: boolean;
  readonly trustProxy: boolean;
  readonly getUserId?: (req: TReq) => string | undefined;
  readonly getUser?: (
    req: TReq,
  ) => TrackeurUser | null | Promise<TrackeurUser | null>;
}

export function trackeurMiddleware<
  TReq extends IncomingMessage = IncomingMessage,
>(
  trackeur: Trackeur,
  options: TrackeurMiddlewareOptions<TReq> = {},
): TrackeurMiddleware<TReq> {
  const resolved: ResolvedOptions<TReq> = {
    ignorePaths: options.ignorePaths ?? DEFAULT_IGNORE_PATHS,
    captureQuery: options.captureQuery ?? false,
    trustProxy: options.trustProxy ?? false,
    ...(options.getUserId ? { getUserId: options.getUserId } : {}),
    ...(options.getUser ? { getUser: options.getUser } : {}),
  };

  return (req, res, next) => {
    trackeur.withScope(() => {
      bindRequest(req, trackeur);
      const pending = readUser(trackeur, req, resolved.getUser);
      if (isPromise(pending)) {
        pending.then(
          (user) => {
            enter(user);
          },
          (error: unknown) => {
            report(trackeur, error);
            enter(null);
          },
        );
        return;
      }
      enter(pending);
    });

    function enter(user: TrackeurUser | null): void {
      try {
        storeUser(req, user);
        trackeur.setUser(user);
        instrument(trackeur, req, res, resolved);
      } catch {
        // La capture ne doit jamais interrompre la réponse.
      }
      next();
    }
  };
}

export function wrapHandler(
  trackeur: Trackeur,
  handler: TrackeurHttpHandler,
  options?: TrackeurMiddlewareOptions,
): TrackeurHttpHandler {
  const middleware = trackeurMiddleware(trackeur, options);
  return (req, res) => {
    middleware(req, res, () => {
      handler(req, res);
    });
  };
}

function instrument<TReq extends IncomingMessage>(
  trackeur: Trackeur,
  req: TReq,
  res: ServerResponse,
  options: ResolvedOptions<TReq>,
): void {
  const pathname = pathnameOf(req.url);
  if (isIgnored(pathname, options.ignorePaths)) {
    return;
  }

  const path = options.captureQuery ? rawPath(req.url) : pathname;
  const requestId = readRequestId(req.headers);
  const startedAt = performance.now();
  let settled = false;

  const complete = (aborted: boolean): void => {
    if (settled) {
      return;
    }
    settled = true;
    safeCapture(trackeur, {
      kind: 'response',
      data: responseData(
        req.method,
        path,
        res.statusCode,
        startedAt,
        requestId,
        aborted,
      ),
      ...userField(requestUser(req)),
    });
  };

  res.once('finish', () => {
    complete(false);
  });
  res.once('close', () => {
    if (!res.writableFinished) {
      complete(true);
    }
  });

  if (!res.headersSent) {
    res.setHeader(REQUEST_ID_HEADER, requestId);
  }
  req.headers[REQUEST_ID_HEADER] = requestId;

  safeCapture(trackeur, {
    kind: 'request',
    data: requestData(
      req,
      path,
      readIp(req, options.trustProxy),
      readUserId(req, options.getUserId),
      requestId,
    ),
    ...userField(requestUser(req)),
  });
}

function requestData(
  req: IncomingMessage,
  path: string | undefined,
  ip: string | undefined,
  userId: string | undefined,
  requestId: string,
): RequestEventData {
  const userAgent = firstHeader(req.headers['user-agent']);
  return {
    requestId,
    ...(req.method !== undefined ? { method: req.method } : {}),
    ...(path !== undefined ? { path } : {}),
    ...(ip !== undefined ? { ip } : {}),
    ...(userAgent !== undefined ? { userAgent } : {}),
    ...(userId !== undefined ? { userId } : {}),
  };
}

function responseData(
  method: string | undefined,
  path: string | undefined,
  statusCode: number,
  startedAt: number,
  requestId: string,
  aborted: boolean,
): ResponseEventData {
  return {
    statusCode,
    durationMs: performance.now() - startedAt,
    requestId,
    aborted,
    ...(method !== undefined ? { method } : {}),
    ...(path !== undefined ? { path } : {}),
  };
}

function userField(
  user: TrackeurUser | null,
): { readonly user: TrackeurUser } | Record<string, never> {
  return user === null ? {} : { user };
}

function readUser<TReq extends IncomingMessage>(
  trackeur: Trackeur,
  req: TReq,
  getUser:
    | ((req: TReq) => TrackeurUser | null | Promise<TrackeurUser | null>)
    | undefined,
): TrackeurUser | null | Promise<TrackeurUser | null> {
  if (!getUser) {
    return null;
  }

  try {
    const user = getUser(req);
    if (isPromise(user)) {
      return user.then((value) => value ?? null);
    }
    return user ?? null;
  } catch (error) {
    report(trackeur, error);
    return null;
  }
}

function isPromise<T>(value: T | Promise<T>): value is Promise<T> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'then' in value &&
    typeof value.then === 'function'
  );
}

function report(trackeur: Trackeur, error: unknown): void {
  const onError = trackeur.config.onError;
  if (!onError) {
    console.warn(error);
    return;
  }

  try {
    onError(error);
  } catch (notifyError) {
    console.warn(notifyError);
  }
}

function safeCapture(trackeur: Trackeur, input: TrackeurEventInput): void {
  try {
    trackeur.capture(input);
  } catch {
    // La capture ne doit jamais interrompre la réponse.
  }
}

function readUserId<TReq extends IncomingMessage>(
  req: TReq,
  getUserId: ((req: TReq) => string | undefined) | undefined,
): string | undefined {
  if (!getUserId) {
    return undefined;
  }

  try {
    const userId = getUserId(req);
    if (typeof userId === 'string' && userId.length > 0) {
      return userId;
    }
  } catch {
    // Un identifiant illisible ne bloque pas la requête.
  }

  return undefined;
}

function readRequestId(headers: IncomingHttpHeaders): string {
  const incoming = firstHeader(headers[REQUEST_ID_HEADER]);
  if (
    incoming !== undefined &&
    incoming.length <= MAX_REQUEST_ID_LENGTH &&
    /^[\x21-\x7e]+$/.test(incoming)
  ) {
    return incoming;
  }
  return randomUUID();
}

function readIp(req: IncomingMessage, trustProxy: boolean): string | undefined {
  if (trustProxy) {
    const forwarded = proxyIp(req.headers);
    if (forwarded !== undefined) {
      return forwarded;
    }
  }
  return normalizeIp(req.socket.remoteAddress);
}

function proxyIp(headers: IncomingHttpHeaders): string | undefined {
  // Premier saut de x-forwarded-for, puis cf-connecting-ip, puis x-real-ip.
  const forwarded = firstForwarded(headers['x-forwarded-for']);
  const cloudflare = firstHeader(headers['cf-connecting-ip']);
  const realIp = firstHeader(headers['x-real-ip']);
  return normalizeIp(forwarded ?? cloudflare ?? realIp);
}

function firstForwarded(
  value: string | string[] | undefined,
): string | undefined {
  const raw = Array.isArray(value) ? value.join(',') : value;
  if (raw === undefined) {
    return undefined;
  }
  const first = raw.split(',')[0]?.trim();
  if (first === undefined || first.length === 0) {
    return undefined;
  }
  return first;
}

function firstHeader(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === undefined) {
    return undefined;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function normalizeIp(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  const normalized = trimmed.replace(/^::ffff:/i, '');
  return normalized.length > 0 ? normalized : undefined;
}

function pathnameOf(url: string | undefined): string | undefined {
  if (url === undefined || url.length === 0) {
    return undefined;
  }
  const queryIndex = url.indexOf('?');
  return queryIndex === -1 ? url : url.slice(0, queryIndex);
}

function rawPath(url: string | undefined): string | undefined {
  if (url === undefined || url.length === 0) {
    return undefined;
  }
  return url;
}

function isIgnored(
  pathname: string | undefined,
  patterns: readonly (string | RegExp)[],
): boolean {
  if (pathname === undefined) {
    return false;
  }
  return patterns.some((pattern) => matches(pattern, pathname));
}

function matches(pattern: string | RegExp, pathname: string): boolean {
  if (typeof pattern === 'string') {
    return pattern === pathname;
  }
  pattern.lastIndex = 0;
  return pattern.test(pathname);
}
