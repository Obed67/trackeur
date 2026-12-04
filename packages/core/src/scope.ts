import type { TrackeurUser } from './types/event.js';
import type { ScopeStorage, TrackeurScope } from './types/scope.js';

export type { ScopeStorage, TrackeurScope };

export function createScope(): TrackeurScope {
  let user: TrackeurUser | null = null;
  return {
    setUser(next) {
      user = next;
    },
    getUser() {
      return user;
    },
  };
}

export function createGlobalScopeStorage(): ScopeStorage {
  let current: TrackeurScope | undefined;
  return {
    getStore() {
      return current;
    },
    run(scope, fn) {
      const previous = current;
      current = scope;
      try {
        return fn();
      } finally {
        current = previous;
      }
    },
  };
}
