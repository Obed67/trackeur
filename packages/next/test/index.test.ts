import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTrackeur, type Config } from '@trackeur/core';
import { createNextTrackeur } from '../src/index.js';

vi.mock('@trackeur/core', () => ({
  createTrackeur: vi.fn((config: Config = {}) => ({ config })),
}));

describe('createNextTrackeur', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('délègue à createTrackeur', () => {
    const config = { serviceName: 'web' };

    const result = createNextTrackeur(config);

    expect(createTrackeur).toHaveBeenCalledOnce();
    expect(createTrackeur).toHaveBeenCalledWith(config);
    expect(result).toEqual({ config });
  });
});
