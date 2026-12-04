import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Trackeur } from '@trackeur/core';
import { requestUser } from './user.js';

const REQUEST_ID_HEADER = 'x-request-id';

export type TrackeurErrorMiddleware = (
  err: unknown,
  req: IncomingMessage,
  res: ServerResponse,
  next: (error?: unknown) => void,
) => void;

export function trackeurErrorHandler(
  trackeur: Trackeur,
): TrackeurErrorMiddleware {
  return (err, req, _res, next) => {
    try {
      const requestId = headerValue(req.headers[REQUEST_ID_HEADER]);
      const user = requestUser(req);
      trackeur.captureError(err, {
        ...(requestId !== undefined ? { requestId } : {}),
        ...(user !== null ? { user } : {}),
      });
    } catch {
      // La capture ne doit pas remplacer le gestionnaire Express.
    }
    next(err);
  };
}

function headerValue(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === undefined) {
    return undefined;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}
