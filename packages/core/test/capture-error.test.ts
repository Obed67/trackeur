import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTrackeur, type Trackeur } from '../src/create-trackeur.js';
import type { TrackeurEvent } from '../src/types/event.js';

function memory() {
  const events: TrackeurEvent[] = [];
  const trackeur = createTrackeur({
    transport: {
      name: 'memory',
      send(event) {
        events.push(event);
      },
    },
  });
  return { events, trackeur };
}

function errorData(events: readonly TrackeurEvent[]) {
  const event = events.find((item) => item.kind === 'error');
  if (event?.kind !== 'error') {
    throw new Error('missing error event');
  }
  return event.data;
}

describe('captureError', () => {
  const instances: Trackeur[] = [];

  afterEach(async () => {
    vi.restoreAllMocks();
    await Promise.all(
      instances.splice(0).map((trackeur) => trackeur.shutdown()),
    );
  });

  it('normalise une Error, une chaîne, un objet et une valeur primitive', async () => {
    const { events, trackeur } = memory();

    trackeur.captureError(new Error('boom'));
    trackeur.captureError('disk full');
    trackeur.captureError({
      name: 'DbError',
      message: 'down',
      stack: 'DbError: down\n    at query',
    });
    trackeur.captureError(404);
    trackeur.captureError(null);
    await trackeur.flush();

    expect(events.map((event) => event.data)).toEqual([
      expect.objectContaining({
        name: 'Error',
        message: 'boom',
      }),
      { name: 'Error', message: 'disk full' },
      {
        name: 'DbError',
        message: 'down',
        stack: 'DbError: down\n    at query',
      },
      { name: 'Error', message: '404' },
      { name: 'Error', message: 'null' },
    ]);
    expect(events[0]?.kind).toBe('error');
    expect(errorData(events)?.stack).toContain('capture-error.test.ts');
  });

  it('limite la chaîne de causes à cinq et ignore une cause circulaire', async () => {
    const { events, trackeur } = memory();
    let current: Error = new Error('cause-0');
    for (let index = 1; index <= 6; index += 1) {
      current = new Error(`cause-${index}`, { cause: current });
    }
    const loop = new Error('loop');
    loop.cause = loop;

    trackeur.captureError(current);
    trackeur.captureError(new Error('top', { cause: 'disk full' }));
    trackeur.captureError(loop);
    await trackeur.flush();

    expect(events[0]?.data).toMatchObject({
      message: 'cause-6',
      cause: [
        'Error: cause-5',
        'Error: cause-4',
        'Error: cause-3',
        'Error: cause-2',
        'Error: cause-1',
      ].join('\n'),
    });
    expect(events[1]?.data).toMatchObject({ cause: 'disk full' });
    expect(events[2]?.data).toMatchObject({
      message: 'loop',
      cause: 'Error: loop',
    });
  });

  it('masque le message et la stack avant l’envoi', async () => {
    const { events, trackeur } = memory();

    trackeur.captureError(new Error('Bearer super-secret failed'));
    await trackeur.flush();

    const data = errorData(events);
    expect(data?.message).toBe('[REDACTED] failed');
    expect(data?.stack).not.toContain('super-secret');
    expect(data?.stack).toContain('[REDACTED]');
  });

  it('relie requestId, userId et tags', async () => {
    const { events, trackeur } = memory();

    trackeur.captureError(new Error('denied'), {
      requestId: 'req-1',
      userId: 'ada',
      tags: ['login'],
    });
    await trackeur.flush();

    expect(errorData(events)).toMatchObject({
      message: 'denied',
      requestId: 'req-1',
      userId: 'ada',
      tags: ['login'],
    });
  });

  it('ne capture qu’une fois la même erreur pendant une seconde', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000);
    const { events, trackeur } = memory();
    const first = new Error('same');
    const second = new Error('same');
    if (first.stack !== undefined) {
      second.stack = first.stack;
    }

    trackeur.captureError(first);
    trackeur.captureError(second, { requestId: 'req-2' });
    trackeur.captureError(new Error('other'));
    await trackeur.flush();

    expect(events).toHaveLength(2);
    expect(events[0]?.data).not.toMatchObject({ requestId: 'req-2' });

    now.mockReturnValue(2_000);
    trackeur.captureError(second);
    await trackeur.flush();

    expect(events).toHaveLength(3);
  });

  it('n’installe pas d’écouteurs tant que captureUnhandled est inactif', () => {
    const uncaught = process.listenerCount('uncaughtException');
    const rejection = process.listenerCount('unhandledRejection');

    memory();

    expect(process.listenerCount('uncaughtException')).toBe(uncaught);
    expect(process.listenerCount('unhandledRejection')).toBe(rejection);
  });

  it('ajoute les écouteurs fatals puis les retire au shutdown', async () => {
    const uncaughtBefore = new Set(process.listeners('uncaughtException'));
    const rejectionBefore = new Set(process.listeners('unhandledRejection'));
    const events: TrackeurEvent[] = [];
    const trackeur = createTrackeur({
      captureUnhandled: true,
      transport: {
        name: 'memory',
        send(event) {
          events.push(event);
        },
      },
    });
    instances.push(trackeur);

    const uncaught = process
      .listeners('uncaughtException')
      .filter((listener) => !uncaughtBefore.has(listener));
    const rejection = process
      .listeners('unhandledRejection')
      .filter((listener) => !rejectionBefore.has(listener));
    expect(uncaught).toHaveLength(1);
    expect(rejection).toHaveLength(1);

    uncaught[0]?.(new Error('fatal'), 'uncaughtException');
    rejection[0]?.('rejected', Promise.resolve());
    await trackeur.shutdown();

    expect(process.listeners('uncaughtException')).toEqual([...uncaughtBefore]);
    expect(process.listeners('unhandledRejection')).toEqual([
      ...rejectionBefore,
    ]);
    expect(events.map((event) => event.data)).toEqual([
      expect.objectContaining({ name: 'Error', message: 'fatal' }),
    ]);
  });
});
