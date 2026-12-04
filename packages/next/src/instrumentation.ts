import type { Trackeur } from '@trackeur/core';
import { readRequestIdValue, safeCaptureError } from './shared.js';
import { userForRequestId } from './user.js';

export interface TrackeurRequestErrorRequest {
  readonly path: string;
  readonly method: string;
  readonly headers: Readonly<
    Record<string, string | readonly string[] | undefined>
  >;
}

export interface TrackeurRequestErrorContext {
  readonly routerKind?: string | undefined;
  readonly routePath?: string | undefined;
  readonly routeType?: string | undefined;
  readonly renderSource?: string | undefined;
  readonly revalidateReason?: string | undefined;
  readonly renderType?: string | undefined;
}

export type TrackeurOnRequestError = (
  error: unknown,
  request: TrackeurRequestErrorRequest,
  context: TrackeurRequestErrorContext,
) => void;

export function trackeurOnRequestError(
  trackeur: Trackeur,
): TrackeurOnRequestError {
  return (error, request) => {
    const requestId = readRequestIdValue(request.headers);
    safeCaptureError(trackeur, error, requestId, userForRequestId(requestId));
  };
}
