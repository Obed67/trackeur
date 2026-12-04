import type { IncomingMessage } from 'node:http';
import type { Trackeur, TrackeurUser } from '@trackeur/core';

const users = new WeakMap<IncomingMessage, TrackeurUser | null>();
const bound = new WeakMap<IncomingMessage, Trackeur>();

export function bindRequest(req: IncomingMessage, trackeur: Trackeur): void {
  bound.set(req, trackeur);
}

export function storeUser(
  req: IncomingMessage,
  user: TrackeurUser | null,
): void {
  users.set(req, user);
}

export function requestUser(req: IncomingMessage): TrackeurUser | null {
  return users.get(req) ?? null;
}

export function identify(
  req: IncomingMessage,
  user: TrackeurUser | null,
): void {
  users.set(req, user);
  bound.get(req)?.setUser(user);
}
