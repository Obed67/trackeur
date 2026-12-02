import { createTrackeur, type Config, type Trackeur } from 'trackeur';

export type { Config, Trackeur };

export function createNodeTrackeur(config: Config = {}): Trackeur {
  return createTrackeur(config);
}
