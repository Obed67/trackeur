import type { Config } from './types/config.js';

export interface Trackeur {
  readonly config: Config;
}

export function createTrackeur(config: Config = {}): Trackeur {
  return { config };
}
