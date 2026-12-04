import type { TrackeurUser } from '@trackeur/core';

export function userFromHeader(request: Request): TrackeurUser | null {
  const id = request.headers.get('x-user-id')?.trim();
  if (id === undefined || id.length === 0) {
    return null;
  }
  return { id, email: `${id}@example.com` };
}
