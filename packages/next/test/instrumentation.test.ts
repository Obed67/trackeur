import {
  createTrackeur,
  type Trackeur,
  type TrackeurEvent,
} from '@trackeur/core';
import { describe, expect, it } from 'vitest';
import { trackeurOnRequestError } from '../src/index.js';

function memoryTrackeur(): { trackeur: Trackeur; events: TrackeurEvent[] } {
  const events: TrackeurEvent[] = [];
  const trackeur = createTrackeur({
    transport: {
      name: 'memory',
      send(event) {
        events.push(event);
      },
    },
  });
  return { trackeur, events };
}

describe('trackeurOnRequestError', () => {
  it('capture l’erreur d’un Server Component avec le requestId', async () => {
    const { trackeur, events } = memoryTrackeur();
    const onRequestError = trackeurOnRequestError(trackeur);
    const error = new Error('render failed');

    onRequestError(
      error,
      {
        path: '/dashboard',
        method: 'GET',
        headers: { 'x-request-id': 'req-render' },
      },
      {
        routerKind: 'App Router',
        routePath: '/dashboard',
        routeType: 'render',
        renderSource: 'react-server-components',
      },
    );
    await trackeur.flush();

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      kind: 'error',
      data: { message: 'render failed', requestId: 'req-render' },
    });
  });

  it('capture l’erreur d’une server action', async () => {
    const { trackeur, events } = memoryTrackeur();
    const onRequestError = trackeurOnRequestError(trackeur);

    onRequestError(
      new Error('action failed'),
      {
        path: '/',
        method: 'POST',
        headers: { 'x-request-id': ['req-action'] },
      },
      { routeType: 'action' },
    );
    await trackeur.flush();

    expect(events[0]).toMatchObject({
      kind: 'error',
      data: { message: 'action failed', requestId: 'req-action' },
    });
  });

  it('omet le requestId quand l’en-tête est absent', async () => {
    const { trackeur, events } = memoryTrackeur();
    trackeurOnRequestError(trackeur)(
      new Error('boom'),
      { path: '/', method: 'GET', headers: {} },
      { routeType: 'render' },
    );
    await trackeur.flush();

    expect(events[0]).toMatchObject({
      kind: 'error',
      data: { message: 'boom' },
    });
    expect(
      events[0]?.kind === 'error' ? events[0].data?.requestId : undefined,
    ).toBeUndefined();
  });

  it('ne propage pas une erreur de capture', () => {
    const broken: Trackeur = {
      config: {},
      capture() {
        return undefined;
      },
      captureError() {
        throw new Error('capture failed');
      },
      setUser() {
        return undefined;
      },
      withScope(fn) {
        return fn();
      },
      runWithScope(fn) {
        return fn();
      },
      flush: () => Promise.resolve(),
      shutdown: () => Promise.resolve(),
    };

    expect(() => {
      trackeurOnRequestError(broken)(
        new Error('boom'),
        { path: '/', method: 'GET', headers: {} },
        { routeType: 'proxy' },
      );
    }).not.toThrow();
  });
});
