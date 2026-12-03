import { createTrackeur, type Config, type Trackeur } from '@trackeur/core';

export type { Config, Trackeur };
export {
  trackeurErrorHandler,
  type TrackeurErrorMiddleware,
} from './error-handler.js';
export {
  trackeurMiddleware,
  wrapHandler,
  type TrackeurHttpHandler,
  type TrackeurMiddleware,
  type TrackeurMiddlewareOptions,
} from './http.js';

export function createNodeTrackeur(config: Config = {}): Trackeur {
  return createTrackeur(config);
}
