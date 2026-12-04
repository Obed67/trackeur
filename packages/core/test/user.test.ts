import { describe, expect, it } from 'vitest';
import { createScope, createTrackeur } from '../src/index.js';
import type { TrackeurEvent } from '../src/types/event.js';
import type { Transport } from '../src/types/transport.js';

function memory(): { transport: Transport; events: TrackeurEvent[] } {
  const events: TrackeurEvent[] = [];
  return {
    events,
    transport: {
      name: 'memory',
      send(event) {
        events.push(event);
      },
    },
  };
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(value),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

describe('utilisateur', () => {
  it('pose l’utilisateur du scope sur la requête et l’erreur', async () => {
    const { transport, events } = memory();
    const trackeur = createTrackeur({ transport });

    trackeur.setUser({ id: 'ada', email: 'ada@example.com' });
    trackeur.capture({ kind: 'request', data: { path: '/users' } });
    trackeur.captureError(new Error('boom'));
    await trackeur.flush();

    expect(events[0]?.user).toEqual({ id: 'ada', email: 'ada@example.com' });
    expect(events[1]?.user).toEqual({ id: 'ada', email: 'ada@example.com' });
  });

  it('efface l’utilisateur avec setUser(null)', async () => {
    const { transport, events } = memory();
    const trackeur = createTrackeur({ transport });

    trackeur.setUser({ id: 'ada' });
    trackeur.capture({ kind: 'auth', data: { action: 'login' } });
    trackeur.setUser(null);
    trackeur.capture({ kind: 'auth', data: { action: 'logout' } });
    trackeur.captureError(new Error('after'));
    await trackeur.flush();

    expect(events[0]?.user).toEqual({ id: 'ada' });
    expect(events[1]?.user).toBeUndefined();
    expect(events[2]?.user).toBeUndefined();
  });

  it('isole un scope créé par withScope et runWithScope', async () => {
    const { transport, events } = memory();
    const trackeur = createTrackeur({ transport });

    trackeur.setUser({ id: 'root' });
    trackeur.withScope(() => {
      trackeur.setUser({ id: 'child' });
      trackeur.capture({ kind: 'auth', data: { action: 'child' } });
    });
    trackeur.runWithScope(() => {
      trackeur.capture({ kind: 'auth', data: { action: 'fresh' } });
    });
    trackeur.capture({ kind: 'auth', data: { action: 'root' } });
    await trackeur.flush();

    expect(events.map((event) => event.user?.id)).toEqual([
      'child',
      undefined,
      'root',
    ]);
  });

  it('remplace l’email par un hash SHA-256 stable', async () => {
    const { transport, events } = memory();
    const email = 'ada@example.com';
    const trackeur = createTrackeur({
      transport,
      user: { hashEmail: true },
    });

    trackeur.setUser({ id: 'ada', email, username: 'ada' });
    trackeur.capture({ kind: 'request', data: { path: '/a' } });
    trackeur.captureError(new Error('boom'));
    await trackeur.flush();

    const expected = await sha256(email);
    expect(events[0]?.user).toEqual({
      id: 'ada',
      email: expected,
      username: 'ada',
    });
    expect(events[1]?.user?.email).toBe(expected);
    expect(JSON.stringify(events)).not.toContain(email);
  });

  it('ne garde que les champs de la liste blanche, plus l’id', async () => {
    const { transport, events } = memory();
    const trackeur = createTrackeur({
      transport,
      user: { fields: ['email', 'role'] },
    });

    trackeur.setUser({
      id: 'ada',
      email: 'ada@example.com',
      username: 'ada',
      role: 'admin',
      plan: 'pro',
    });
    trackeur.capture({ kind: 'request', data: { path: '/a' } });
    await trackeur.flush();

    expect(events[0]?.user).toEqual({
      id: 'ada',
      email: 'ada@example.com',
      role: 'admin',
    });
  });

  it('masque aussi les secrets portés par l’utilisateur', async () => {
    const { transport, events } = memory();
    const trackeur = createTrackeur({ transport });

    trackeur.setUser({ id: 'ada', password: 'secret' });
    trackeur.capture({ kind: 'auth', data: { action: 'login' } });
    await trackeur.flush();

    expect(events[0]?.user).toEqual({ id: 'ada', password: '[REDACTED]' });
  });

  it('createScope retient puis efface l’utilisateur', () => {
    const scope = createScope();
    scope.setUser({ id: 'ada' });
    expect(scope.getUser()).toEqual({ id: 'ada' });
    scope.setUser(null);
    expect(scope.getUser()).toBeNull();
  });
});
