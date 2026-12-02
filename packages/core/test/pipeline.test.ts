import { describe, expect, it, vi } from 'vitest';
import { createTrackeur } from '../src/create-trackeur.js';
import type { TrackeurEvent } from '../src/types/event.js';
import type { Transport } from '../src/types/transport.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function request(path = '/in') {
  return { kind: 'request' as const, data: { path } };
}

function sentEvent(transport: Transport): TrackeurEvent {
  const event = vi.mocked(transport.send).mock.calls[0]?.[0];
  if (!event) {
    throw new Error('transport.send was not called');
  }
  return event;
}

describe('pipeline', () => {
  it('ajoute un id et un timestamp', async () => {
    const send = vi.fn();
    const trackeur = createTrackeur({
      transport: { name: 'memory', send },
    });
    const before = Date.now();

    trackeur.capture(request());
    await trackeur.flush();

    const event = sentEvent({ name: 'memory', send });
    expect(event.id).toMatch(UUID);
    expect(Date.parse(event.timestamp)).toBeGreaterThanOrEqual(before);
    expect(event).toMatchObject({ kind: 'request', data: { path: '/in' } });
  });

  it('exécute les plugins dans l’ordre et transmet l’événement modifié', async () => {
    const order: string[] = [];
    const send = vi.fn();
    const trackeur = createTrackeur({
      transport: { name: 'memory', send },
      plugins: [
        {
          name: 'first',
          async beforeSend(event) {
            order.push('first:start');
            await Promise.resolve();
            order.push('first:end');
            if (event.kind !== 'request') {
              return event;
            }
            return { ...event, data: { path: '/mutated' } };
          },
        },
        {
          name: 'second',
          beforeSend(event) {
            const path = event.kind === 'request' ? event.data?.path : '';
            order.push(`second:${path ?? ''}`);
            return event;
          },
        },
      ],
    });

    trackeur.capture(request());
    await trackeur.flush();

    expect(order).toEqual(['first:start', 'first:end', 'second:/mutated']);
    expect(sentEvent({ name: 'memory', send }).data).toEqual({
      path: '/mutated',
    });
  });

  it('supprime l’événement quand beforeSend retourne null', async () => {
    const send = vi.fn();
    const third = vi.fn((event: TrackeurEvent) => event);
    const trackeur = createTrackeur({
      transport: { name: 'memory', send },
      plugins: [
        { name: 'keep', beforeSend: (event) => event },
        { name: 'drop', beforeSend: () => null },
        { name: 'later', beforeSend: third },
      ],
    });

    trackeur.capture(request());
    await trackeur.flush();

    expect(send).not.toHaveBeenCalled();
    expect(third).not.toHaveBeenCalled();
  });

  it('attrape une erreur de transport sans planter', async () => {
    const onError = vi.fn();
    const trackeur = createTrackeur({
      onError,
      transport: {
        name: 'memory',
        send() {
          throw new Error('down');
        },
      },
    });

    expect(() =>
      trackeur.capture({ kind: 'error', data: { message: 'x' } }),
    ).not.toThrow();
    await expect(trackeur.flush()).resolves.toBeUndefined();
    expect(onError).toHaveBeenCalledOnce();
    expect(onError.mock.calls[0]?.[0]).toBeInstanceOf(Error);
  });

  it('utilise console.warn quand onError est absent', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const trackeur = createTrackeur({
      transport: {
        name: 'memory',
        send() {
          throw new Error('down');
        },
      },
    });

    trackeur.capture({ kind: 'security', data: { attackType: 'probe' } });
    await trackeur.flush();

    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it('attrape une erreur de plugin sans appeler le transport', async () => {
    const onError = vi.fn();
    const send = vi.fn();
    const trackeur = createTrackeur({
      onError,
      transport: { name: 'memory', send },
      plugins: [
        {
          name: 'broken',
          beforeSend() {
            throw new Error('plugin');
          },
        },
      ],
    });

    expect(() => trackeur.capture(request())).not.toThrow();
    await trackeur.flush();

    expect(onError).toHaveBeenCalledOnce();
    expect(send).not.toHaveBeenCalled();
  });

  it('ne fait rien sans transport', async () => {
    const beforeSend = vi.fn((event: TrackeurEvent) => event);
    const trackeur = createTrackeur({
      plugins: [{ name: 'unused', beforeSend }],
    });

    expect(() => trackeur.capture(request())).not.toThrow();
    await trackeur.flush();

    expect(beforeSend).not.toHaveBeenCalled();
  });

  it('attend un transport asynchrone dans flush', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let finished = false;
    const trackeur = createTrackeur({
      transport: {
        name: 'slow',
        async send() {
          await gate;
          finished = true;
        },
      },
    });

    trackeur.capture(request());
    let flushDone = false;
    const flushing = trackeur.flush().then(() => {
      flushDone = true;
    });

    expect(flushDone).toBe(false);
    expect(finished).toBe(false);

    release();
    await flushing;

    expect(flushDone).toBe(true);
    expect(finished).toBe(true);
  });

  it('ignore les captures qui suivent shutdown', async () => {
    const send = vi.fn();
    const trackeur = createTrackeur({
      transport: { name: 'memory', send },
    });

    trackeur.capture(request('/first'));
    await trackeur.shutdown();
    trackeur.capture(request('/second'));
    await trackeur.flush();

    expect(send).toHaveBeenCalledOnce();
    expect(sentEvent({ name: 'memory', send }).data).toEqual({
      path: '/first',
    });
  });

  it('appelle setup une seule fois à la création', async () => {
    const setup = vi.fn();
    const trackeur = createTrackeur({
      transport: { name: 'memory', send: vi.fn() },
      plugins: [{ name: 'once', setup }],
    });

    trackeur.capture(request());
    trackeur.capture(request());
    await trackeur.flush();

    expect(setup).toHaveBeenCalledOnce();
  });

  it('masque après beforeSend sans modifier la saisie', async () => {
    const data = { path: '/pay', password: 'secret' };
    const seen: string[] = [];
    const send = vi.fn();
    const trackeur = createTrackeur({
      transport: { name: 'memory', send },
      plugins: [
        {
          name: 'see',
          beforeSend(event) {
            if (
              event.kind === 'request' &&
              event.data &&
              'password' in event.data
            ) {
              const password = event.data.password;
              if (typeof password === 'string') {
                seen.push(password);
              }
            }
            return event;
          },
        },
      ],
    });

    trackeur.capture({ kind: 'request', data });
    await trackeur.flush();

    expect(seen).toEqual(['secret']);
    expect(data.password).toBe('secret');
    expect(sentEvent({ name: 'memory', send }).data).toMatchObject({
      path: '/pay',
      password: '[REDACTED]',
    });
  });
});
