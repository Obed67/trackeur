import type { TrackeurUser } from '@trackeur/core';

const users = new WeakMap<object, TrackeurUser | null>();
const byRequestId = new Map<string, TrackeurUser>();
const MAX_REQUESTS = 1000;

export function storeUser(
  request: object,
  user: TrackeurUser | null,
  requestId: string | undefined,
): void {
  users.set(request, user);
  if (requestId === undefined) {
    return;
  }
  if (user === null) {
    byRequestId.delete(requestId);
    return;
  }
  remember(requestId, user);
}

export function requestUser(request: object): TrackeurUser | null {
  return users.get(request) ?? null;
}

export function userForRequestId(
  requestId: string | undefined,
): TrackeurUser | null {
  if (requestId === undefined) {
    return null;
  }
  return byRequestId.get(requestId) ?? null;
}

export function identify(request: Request, user: TrackeurUser | null): void {
  const requestId = text(request.headers.get('x-request-id'));
  storeUser(request, user, requestId);
}

function remember(requestId: string, user: TrackeurUser): void {
  if (byRequestId.has(requestId)) {
    byRequestId.delete(requestId);
  }
  byRequestId.set(requestId, user);
  while (byRequestId.size > MAX_REQUESTS) {
    const oldest = byRequestId.keys().next().value;
    if (oldest === undefined) {
      return;
    }
    byRequestId.delete(oldest);
  }
}

function text(value: string | null): string | undefined {
  if (value === null) {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}
