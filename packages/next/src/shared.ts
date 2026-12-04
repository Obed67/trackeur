import type {
  RequestEventData,
  ResponseEventData,
  Trackeur,
  TrackeurEventInput,
  TrackeurUser,
} from '@trackeur/core';

export const REQUEST_ID_HEADER = 'x-request-id';

const MAX_REQUEST_ID_LENGTH = 200;
const FORWARDED_FOR_HEADER = 'x-forwarded-for';
const REAL_IP_HEADER = 'x-real-ip';

export const DEFAULT_IGNORE_PATHS: readonly (string | RegExp)[] = [
  '/_next',
  '/favicon.ico',
  '/health',
];

export interface TrackeurNextOptions<TRequest extends Request = Request> {
  readonly ignorePaths?: readonly (string | RegExp)[];
  readonly captureQuery?: boolean;
  readonly getUserId?: (request: TRequest) => string | undefined;
  readonly getUser?: (
    request: TRequest,
  ) => TrackeurUser | null | Promise<TrackeurUser | null>;
}

export interface ResolvedNextOptions<TRequest extends Request> {
  readonly ignorePaths: readonly (string | RegExp)[];
  readonly captureQuery: boolean;
  readonly getUserId?: (request: TRequest) => string | undefined;
  readonly getUser?: (
    request: TRequest,
  ) => TrackeurUser | null | Promise<TrackeurUser | null>;
}

export type HeaderRecord = Readonly<
  Record<string, string | readonly string[] | undefined>
>;

export function resolveOptions<TRequest extends Request>(
  options?: TrackeurNextOptions<TRequest>,
): ResolvedNextOptions<TRequest> {
  return {
    ignorePaths: options?.ignorePaths ?? DEFAULT_IGNORE_PATHS,
    captureQuery: options?.captureQuery ?? false,
    ...(options?.getUserId ? { getUserId: options.getUserId } : {}),
    ...(options?.getUser ? { getUser: options.getUser } : {}),
  };
}

export function safeCapture(
  trackeur: Trackeur,
  input: TrackeurEventInput,
): void {
  try {
    trackeur.capture(input);
  } catch {
    // La capture ne doit jamais interrompre la réponse.
  }
}

export function safeCaptureError(
  trackeur: Trackeur,
  error: unknown,
  requestId: string | undefined,
  user?: TrackeurUser | null,
): void {
  try {
    trackeur.captureError(error, {
      ...(requestId !== undefined ? { requestId } : {}),
      ...(user ? { user } : {}),
    });
  } catch {
    // La capture ne doit jamais remplacer l'erreur d'origine.
  }
}

export function userField(
  user: TrackeurUser | null,
): { readonly user: TrackeurUser } | Record<string, never> {
  return user === null ? {} : { user };
}

export function loadUser<TRequest extends Request>(
  trackeur: Trackeur,
  request: TRequest,
  getUser: ResolvedNextOptions<TRequest>['getUser'],
): TrackeurUser | null | Promise<TrackeurUser | null> {
  if (!getUser) {
    return null;
  }

  try {
    const user = getUser(request);
    if (isPromise(user)) {
      return user.then(
        (value) => value ?? null,
        (error: unknown) => {
          report(trackeur, error);
          return null;
        },
      );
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

export function readRequestId(request: Request): string {
  return (
    validRequestId(request.headers.get(REQUEST_ID_HEADER)) ?? createRequestId()
  );
}

export function readRequestIdValue(headers: HeaderRecord): string | undefined {
  return validRequestId(headerFromRecord(headers, REQUEST_ID_HEADER));
}

export function requestPathname(request: Request): string | undefined {
  const url = parseUrl(request);
  return url?.pathname;
}

export function requestPath(
  request: Request,
  captureQuery: boolean,
): string | undefined {
  const url = parseUrl(request);
  if (url === undefined) {
    return undefined;
  }
  if (!captureQuery || url.search.length === 0) {
    return url.pathname;
  }
  return `${url.pathname}${url.search}`;
}

export function requestEventData<TRequest extends Request>(
  request: TRequest,
  path: string | undefined,
  requestId: string,
  getUserId: ((request: TRequest) => string | undefined) | undefined,
): RequestEventData {
  const ip = readIp(request);
  const userAgent = textHeader(request.headers.get('user-agent'));
  const userId = readUserId(request, getUserId);
  return {
    requestId,
    method: request.method,
    ...(path !== undefined ? { path } : {}),
    ...(ip !== undefined ? { ip } : {}),
    ...(userAgent !== undefined ? { userAgent } : {}),
    ...(userId !== undefined ? { userId } : {}),
  };
}

export function responseEventData(
  method: string,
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
    method,
    ...(path !== undefined ? { path } : {}),
  };
}

export function isIgnored(
  pathname: string | undefined,
  patterns: readonly (string | RegExp)[],
): boolean {
  if (pathname === undefined) {
    return false;
  }
  return patterns.some((pattern) => matches(pattern, pathname));
}

export function readIp(request: Request): string | undefined {
  const forwarded = firstForwarded(request.headers.get(FORWARDED_FOR_HEADER));
  if (forwarded !== undefined) {
    return forwarded;
  }
  return normalizeIp(request.headers.get(REAL_IP_HEADER));
}

function readUserId<TRequest extends Request>(
  request: TRequest,
  getUserId: ((request: TRequest) => string | undefined) | undefined,
): string | undefined {
  if (!getUserId) {
    return undefined;
  }

  try {
    const userId = getUserId(request);
    if (typeof userId === 'string' && userId.length > 0) {
      return userId;
    }
  } catch {
    // Un identifiant illisible ne bloque pas la requête.
  }

  return undefined;
}

function headerFromRecord(
  headers: HeaderRecord,
  name: string,
): string | undefined {
  const value = headers[name] ?? headers[name.toLowerCase()];
  const raw = Array.isArray(value) ? value[0] : value;
  return textHeader(raw);
}

function textHeader(value: string | null | undefined): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function validRequestId(value: string | null | undefined): string | undefined {
  const incoming = textHeader(value)?.split(',')[0]?.trim();
  if (
    incoming !== undefined &&
    incoming.length <= MAX_REQUEST_ID_LENGTH &&
    /^[\x21-\x7e]+$/.test(incoming)
  ) {
    return incoming;
  }
  return undefined;
}

function createRequestId(): string {
  return globalThis.crypto.randomUUID();
}

function firstForwarded(value: string | null): string | undefined {
  if (value === null) {
    return undefined;
  }
  const first = value.split(',')[0]?.trim();
  return normalizeIp(first);
}

function normalizeIp(value: string | null | undefined): string | undefined {
  const trimmed = textHeader(value);
  if (trimmed === undefined) {
    return undefined;
  }
  const normalized = trimmed.replace(/^::ffff:/i, '');
  return normalized.length > 0 ? normalized : undefined;
}

function parseUrl(request: Request): URL | undefined {
  try {
    return new URL(request.url);
  } catch {
    return undefined;
  }
}

function matches(pattern: string | RegExp, pathname: string): boolean {
  if (typeof pattern === 'string') {
    return (
      pathname === pattern ||
      pathname.startsWith(pattern.endsWith('/') ? pattern : `${pattern}/`)
    );
  }
  pattern.lastIndex = 0;
  return pattern.test(pathname);
}
