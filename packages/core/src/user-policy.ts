import type { TrackeurUser } from './types/event.js';
import type { UserOptions } from './types/config.js';

export async function prepareUser(
  user: TrackeurUser,
  options: UserOptions | undefined,
): Promise<TrackeurUser> {
  const picked = pickFields(user, options?.fields);
  if (options?.hashEmail !== true) {
    return picked;
  }
  return hashEmail(picked);
}

function pickFields(
  user: TrackeurUser,
  fields: readonly string[] | undefined,
): TrackeurUser {
  if (fields === undefined) {
    return { ...user };
  }

  const allowed = new Set(fields);
  const next = mutableUser(user.id);
  for (const key of Object.keys(user)) {
    if (key !== 'id' && allowed.has(key)) {
      next[key] = user[key];
    }
  }
  return next;
}

async function hashEmail(user: TrackeurUser): Promise<TrackeurUser> {
  if (typeof user.email !== 'string' || user.email.length === 0) {
    return user;
  }

  const hashed = await sha256(user.email);
  if (hashed === undefined) {
    return omitEmail(user);
  }
  return { ...user, email: hashed };
}

function omitEmail(user: TrackeurUser): TrackeurUser {
  const next = mutableUser(user.id);
  for (const key of Object.keys(user)) {
    if (key !== 'email') {
      next[key] = user[key];
    }
  }
  return next;
}

function mutableUser(id: string): TrackeurUser & Record<string, unknown> {
  const user: TrackeurUser & Record<string, unknown> = { id };
  return user;
}

async function sha256(value: string): Promise<string | undefined> {
  const subtle = globalThis.crypto?.subtle;
  if (subtle === undefined) {
    return undefined;
  }

  let digest: ArrayBuffer;
  try {
    digest = await subtle.digest('SHA-256', new TextEncoder().encode(value));
  } catch {
    return undefined;
  }
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex;
}
