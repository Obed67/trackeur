import { describe, expect, it } from 'vitest';
import { createTrackeur } from '../src/create-trackeur.js';

describe('createTrackeur', () => {
  it('conserve la configuration reçue', () => {
    const config = { serviceName: 'api' };
    const trackeur = createTrackeur(config);

    expect(trackeur.config).toBe(config);
  });

  it('accepte une configuration vide', () => {
    const trackeur = createTrackeur();

    expect(trackeur.config).toEqual({});
  });
});
