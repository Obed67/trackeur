import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  createTrackeur,
  type Trackeur,
  type TrackeurEvent,
} from '@trackeur/core';
import { describe, expect, it, vi } from 'vitest';
import { trackeurErrorHandler } from '../src/index.js';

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

function request(headers: IncomingMessage['headers']): IncomingMessage {
  return { headers } as IncomingMessage;
}

describe('trackeurErrorHandler', () => {
  it('capture l’erreur avec le requestId puis appelle next(err)', async () => {
    const { events, trackeur } = memory();
    const handler = trackeurErrorHandler(trackeur);
    const error = new Error('boom');
    const res = {
      statusCode: 200,
      setHeader: vi.fn(),
      end: vi.fn(),
    };
    const next = vi.fn();

    handler(
      error,
      request({ 'x-request-id': 'req-9' }),
      res as unknown as ServerResponse,
      next,
    );
    await trackeur.flush();

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(error);
    expect(res.setHeader).not.toHaveBeenCalled();
    expect(res.end).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(200);
    expect(events[0]).toMatchObject({
      kind: 'error',
      data: { message: 'boom', requestId: 'req-9' },
    });
  });

  it('appelle next(err) même si la capture lève', () => {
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
    const error = new Error('boom');
    const next = vi.fn();

    trackeurErrorHandler(broken)(
      error,
      request({}),
      {} as unknown as ServerResponse,
      next,
    );

    expect(next).toHaveBeenCalledWith(error);
  });
});
