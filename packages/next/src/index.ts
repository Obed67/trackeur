import { createTrackeur, type Config, type Trackeur } from '@trackeur/core';

export type { Config, Trackeur };
export {
  trackeurProxy,
  withTrackeur,
  type TrackeurNextOptions,
  type TrackeurProxyHandler,
  type TrackeurRouteHandler,
} from './http.js';
export { identify } from './user.js';
export {
  trackeurOnRequestError,
  type TrackeurOnRequestError,
  type TrackeurRequestErrorContext,
  type TrackeurRequestErrorRequest,
} from './instrumentation.js';

export function createNextTrackeur(config: Config = {}): Trackeur {
  return createTrackeur(config);
}
