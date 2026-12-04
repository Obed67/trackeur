import { createTrackeur, type TrackeurEvent } from '@trackeur/core';
import { describe, expect, it } from 'vitest';
import {
  identify,
  trackeurOnRequestError,
  trackeurProxy,
  withTrackeur,
} from '../src/index.js';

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

function incoming(path: string, headers?: Record<string, string>): Request {
  return new Request(`http://localhost${path}`, {
    ...(headers !== undefined ? { headers } : {}),
  });
}

describe('utilisateur Next', () => {
  it('pose getUser sur la requête et identify sur la réponse', async () => {
    const { trackeur, events } = memory();
    const wrapped = withTrackeur(
      async (request) => {
        identify(request, {
          id: 'grace',
          email: 'grace@example.com',
          role: 'admin',
        });
        return new Response('ok');
      },
      trackeur,
      {
        getUser(request) {
          const id = request.headers.get('x-user-id');
          return id === null ? null : { id, email: `${id}@example.com` };
        },
      },
    );

    const response = await wrapped(
      incoming('/users', { 'x-user-id': 'ada' }),
      undefined,
    );
    await trackeur.flush();

    expect(response.status).toBe(200);
    expect(events[0]?.user).toEqual({ id: 'ada', email: 'ada@example.com' });
    expect(events[1]?.user).toEqual({
      id: 'grace',
      email: 'grace@example.com',
      role: 'admin',
    });
  });

  it('propage l’utilisateur jusqu’à onRequestError', async () => {
    const { trackeur, events } = memory();
    const proxy = trackeurProxy(trackeur, {
      getUser: () => ({ id: 'ada', email: 'ada@example.com' }),
    });
    const response = await proxy(
      incoming('/users', { 'x-request-id': 'req-ada' }),
    );
    trackeurOnRequestError(trackeur)(
      new Error('render'),
      {
        path: '/users',
        method: 'GET',
        headers: { 'x-request-id': 'req-ada' },
      },
      { routeType: 'render' },
    );
    await trackeur.flush();

    expect(response.headers.get('x-request-id')).toBe('req-ada');
    const error = events.find((event) => event.kind === 'error');
    expect(error?.user).toEqual({ id: 'ada', email: 'ada@example.com' });
  });

  it('laisse la requête aboutir quand getUser lève, et prévient onError', async () => {
    const warnings: unknown[] = [];
    const events: TrackeurEvent[] = [];
    const trackeur = createTrackeur({
      onError(error) {
        warnings.push(error);
      },
      transport: {
        name: 'memory',
        send(event) {
          events.push(event);
        },
      },
    });
    const wrapped = withTrackeur(async () => new Response('ok'), trackeur, {
      getUser() {
        throw new Error('session illisible');
      },
    });

    const response = await wrapped(incoming('/users'), undefined);
    await trackeur.flush();

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('ok');
    expect(warnings).toHaveLength(1);
    expect(events[0]?.user).toBeUndefined();
    expect(events.some((event) => event.kind === 'response')).toBe(true);
  });

  it('setUser(null) via identify retire l’utilisateur de la réponse', async () => {
    const { trackeur, events } = memory();
    const wrapped = withTrackeur(
      async (request) => {
        identify(request, null);
        return new Response('ok');
      },
      trackeur,
      {
        getUser: () => ({ id: 'ada' }),
      },
    );

    await wrapped(incoming('/users'), undefined);
    await trackeur.flush();

    expect(events[0]?.user).toEqual({ id: 'ada' });
    expect(events[1]?.user).toBeUndefined();
  });
});
