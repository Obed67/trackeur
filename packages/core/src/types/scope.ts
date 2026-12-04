import type { TrackeurUser } from './event.js';

export interface TrackeurScope {
  setUser(user: TrackeurUser | null): void;
  getUser(): TrackeurUser | null;
}

export interface ScopeStorage {
  getStore(): TrackeurScope | undefined;
  run<T>(scope: TrackeurScope, fn: () => T): T;
}
