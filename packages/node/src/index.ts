import { createTrackeur, type Config, type Trackeur } from 'trackeur';

export type { Config, Trackeur };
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
