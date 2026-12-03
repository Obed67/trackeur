import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTrackeur, type Config } from '@trackeur/core';
import { createNodeTrackeur } from '../src/index.js';

vi.mock('@trackeur/core', () => ({
  createTrackeur: vi.fn((config: Config = {}) => ({ config })),
}));

describe('createNodeTrackeur', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('délègue à createTrackeur', () => {
    const config = { serviceName: 'api' };

    const result = createNodeTrackeur(config);

    expect(createTrackeur).toHaveBeenCalledOnce();
    expect(createTrackeur).toHaveBeenCalledWith(config);
    expect(result).toEqual({ config });
  });
});
