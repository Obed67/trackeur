import { AsyncLocalStorage } from 'node:async_hooks';
import type { ScopeStorage, TrackeurScope } from '@trackeur/core';

export function createAsyncScopeStorage(): ScopeStorage {
  const storage = new AsyncLocalStorage<TrackeurScope>();
  return {
    getStore() {
      return storage.getStore();
    },
    run(scope, fn) {
      return storage.run(scope, fn);
    },
  };
}
