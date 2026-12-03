import { createTrackeur, type Config, type Trackeur } from '@trackeur/core';

export type { Config, Trackeur };

export function createNextTrackeur(config: Config = {}): Trackeur {
  return createTrackeur(config);
}
