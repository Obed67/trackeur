import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTrackeur, type Config, type ScopeStorage } from '@trackeur/core';
import { createNodeTrackeur } from '../src/index.js';

vi.mock('@trackeur/core', () => ({
  createTrackeur: vi.fn((config: Config = {}) => ({ config })),
}));

describe('createNodeTrackeur', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('délègue à createTrackeur avec un scope isolé', () => {
    const config = { serviceName: 'api' };

    const result = createNodeTrackeur(config);
    const passed = vi.mocked(createTrackeur).mock.calls[0]?.[0];

    expect(createTrackeur).toHaveBeenCalledOnce();
    expect(passed?.serviceName).toBe('api');
    expect(passed?.scopeStorage?.getStore()).toBeUndefined();
    expect(result).toEqual({ config: passed });
  });

  it('conserve un scopeStorage fourni', () => {
    const scopeStorage: ScopeStorage = {
      getStore: () => undefined,
      run(_scope, fn) {
        return fn();
      },
    };

    createNodeTrackeur({ scopeStorage });

    expect(createTrackeur).toHaveBeenCalledWith({ scopeStorage });
  });
});
