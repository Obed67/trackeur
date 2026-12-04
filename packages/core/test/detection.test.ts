import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTrackeur, type Trackeur } from '../src/create-trackeur.js';
import { detectionPlugin, type DetectionOptions } from '../src/detection.js';
import type {
  TrackeurEvent,
  TrackeurSecurityEvent,
} from '../src/types/event.js';

const disabled = { enabled: false } as const;

afterEach(() => {
  vi.useRealTimers();
});

describe('detectionPlugin', () => {
  it('déclenche bruteForce au seuil exact', async () => {
    const harness = open({
      bruteForce: { threshold: 3, windowMs: 10_000, severity: 'high' },
    });
    exchange(harness.trackeur, {
      ip: '203.0.113.10',
      path: '/users',
      status: 401,
    });
    exchange(harness.trackeur, {
      ip: '203.0.113.10',
      path: '/login',
      status: 401,
      userId: 'ada',
    });
    exchange(harness.trackeur, {
      ip: '203.0.113.10',
      path: '/api/login',
      status: 401,
      userId: 'ada',
    });
    await harness.flush();
    expect(harness.security()).toEqual([]);

    exchange(harness.trackeur, {
      ip: '203.0.113.10',
      path: '/signin',
      status: 401,
      userId: 'ada',
    });
    await harness.flush();

    const [found] = harness.security();
    expect(harness.security()).toHaveLength(1);
    expect(found?.data).toMatchObject({
      rule: 'bruteForce',
      attackType: 'bruteForce',
      severity: 'high',
      ip: '203.0.113.10',
      userId: 'ada',
      count: 3,
      windowMs: 10_000,
      routes: ['/login', '/api/login', '/signin'],
    });
    expect(found?.user).toEqual({ id: 'ada' });
    expect(found?.data?.eventIds).toHaveLength(3);
  });

  it('déclenche spike401_403 au seuil exact', async () => {
    const harness = open({
      spike401_403: { threshold: 3, windowMs: 10_000, severity: 'medium' },
    });
    respond(harness.trackeur, 401);
    respond(harness.trackeur, 403);
    await harness.flush();
    expect(harness.security()).toEqual([]);

    respond(harness.trackeur, 401);
    await harness.flush();
    expect(harness.security()).toHaveLength(1);
    expect(harness.security()[0]?.data).toMatchObject({
      rule: 'spike401_403',
      severity: 'medium',
      count: 3,
    });
  });

  it('déclenche spike500 au seuil exact', async () => {
    const harness = open({
      spike500: { threshold: 2, windowMs: 10_000 },
    });
    respond(harness.trackeur, 500, '/boom');
    respond(harness.trackeur, 404, '/missing');
    await harness.flush();
    expect(harness.security()).toEqual([]);

    respond(harness.trackeur, 503, '/boom');
    await harness.flush();
    expect(harness.security()).toHaveLength(1);
    expect(harness.security()[0]?.data).toMatchObject({
      rule: 'spike500',
      severity: 'high',
      count: 2,
      routes: ['/boom'],
    });
  });

  it('déclenche routeScan au seuil exact, sur des chemins distincts', async () => {
    const harness = open({
      routeScan: { threshold: 3, windowMs: 10_000 },
    });
    exchange(harness.trackeur, {
      ip: '198.51.100.4',
      path: '/.env',
      status: 404,
    });
    exchange(harness.trackeur, {
      ip: '198.51.100.4',
      path: '/.env',
      status: 404,
    });
    exchange(harness.trackeur, {
      ip: '198.51.100.4',
      path: '/wp-admin',
      status: 404,
    });
    exchange(harness.trackeur, {
      ip: '198.51.100.4',
      path: '/missing-page',
      status: 404,
    });
    await harness.flush();
    expect(harness.security()).toEqual([]);

    exchange(harness.trackeur, {
      ip: '198.51.100.4',
      path: '/phpmyadmin',
      status: 404,
    });
    await harness.flush();
    expect(harness.security()).toHaveLength(1);
    expect(harness.security()[0]?.data).toMatchObject({
      rule: 'routeScan',
      severity: 'high',
      ip: '198.51.100.4',
      count: 3,
      routes: ['/.env', '/wp-admin', '/phpmyadmin'],
    });
  });

  it('oublie les événements sortis de la fenêtre', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-01T00:00:00.000Z'));
    const harness = open({
      bruteForce: { threshold: 3, windowMs: 10_000 },
    });
    exchange(harness.trackeur, {
      ip: '203.0.113.10',
      path: '/login',
      status: 401,
    });
    exchange(harness.trackeur, {
      ip: '203.0.113.10',
      path: '/login',
      status: 401,
    });
    await harness.flush();
    expect(harness.security()).toEqual([]);

    vi.advanceTimersByTime(10_000);
    exchange(harness.trackeur, {
      ip: '203.0.113.10',
      path: '/login',
      status: 401,
    });
    await harness.flush();
    expect(harness.security()).toEqual([]);

    exchange(harness.trackeur, {
      ip: '203.0.113.10',
      path: '/login',
      status: 401,
    });
    exchange(harness.trackeur, {
      ip: '203.0.113.10',
      path: '/login',
      status: 401,
    });
    await harness.flush();
    expect(harness.security()).toHaveLength(1);
  });

  it('nettoie une fenêtre expirée sans nouvel événement', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-01T00:00:00.000Z'));
    const harness = open({
      cleanupIntervalMs: 1_000,
      bruteForce: { threshold: 5, windowMs: 1_000 },
    });
    exchange(harness.trackeur, {
      ip: '203.0.113.10',
      path: '/login',
      status: 401,
    });
    await harness.flush();
    expect(harness.plugin.size).toBe(1);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(harness.plugin.size).toBe(0);
  });

  it('respecte le cooldown pour une même règle et une même clé', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-01T00:00:00.000Z'));
    const harness = open({
      cooldownMs: 30_000,
      spike401_403: { threshold: 3, windowMs: 60_000 },
    });
    respond(harness.trackeur, 401);
    respond(harness.trackeur, 401);
    respond(harness.trackeur, 401);
    await harness.flush();
    expect(harness.security()).toHaveLength(1);

    respond(harness.trackeur, 401);
    respond(harness.trackeur, 401);
    respond(harness.trackeur, 401);
    await harness.flush();
    expect(harness.security()).toHaveLength(1);

    vi.advanceTimersByTime(30_000);
    respond(harness.trackeur, 401);
    respond(harness.trackeur, 401);
    respond(harness.trackeur, 401);
    await harness.flush();
    expect(harness.security()).toHaveLength(2);
  });

  it('ne mélange pas deux IP', async () => {
    const harness = open({
      bruteForce: { threshold: 3, windowMs: 10_000 },
    });
    exchange(harness.trackeur, {
      ip: '203.0.113.1',
      path: '/login',
      status: 401,
    });
    exchange(harness.trackeur, {
      ip: '203.0.113.1',
      path: '/login',
      status: 401,
    });
    exchange(harness.trackeur, {
      ip: '203.0.113.2',
      path: '/login',
      status: 401,
    });
    exchange(harness.trackeur, {
      ip: '203.0.113.2',
      path: '/login',
      status: 401,
    });
    await harness.flush();
    expect(harness.security()).toEqual([]);

    exchange(harness.trackeur, {
      ip: '203.0.113.1',
      path: '/login',
      status: 401,
    });
    await harness.flush();
    expect(harness.security().map((event) => event.data?.ip)).toEqual([
      '203.0.113.1',
    ]);
  });

  it('garde la mémoire bornée sous un flot d’IP', async () => {
    const maxKeys = 30;
    const harness = open({
      maxKeys,
      bruteForce: { threshold: 50, windowMs: 60_000 },
    });
    for (let index = 0; index < 2000; index += 1) {
      exchange(harness.trackeur, {
        ip: `198.51.100.${index}`,
        path: '/login',
        status: 401,
      });
    }
    await harness.flush();
    expect(harness.plugin.size).toBeGreaterThan(0);
    expect(harness.plugin.size).toBeLessThanOrEqual(maxKeys);
    expect(harness.security()).toEqual([]);
  }, 20_000);

  it('applique une règle personnalisée', async () => {
    const harness = open({
      rules: [
        {
          name: 'reset-storm',
          severity: 'low',
          threshold: 2,
          windowMs: 5_000,
          match: (event) =>
            event.kind === 'auth' && event.data?.success === false,
          key: (event) => event.user?.id ?? null,
        },
      ],
    });
    harness.trackeur.capture({
      kind: 'auth',
      user: { id: 'ada' },
      data: { action: 'reset', success: false, userId: 'ada' },
    });
    harness.trackeur.capture({
      kind: 'auth',
      user: { id: 'grace' },
      data: { action: 'reset', success: false, userId: 'grace' },
    });
    await harness.flush();
    expect(harness.security()).toEqual([]);

    harness.trackeur.capture({
      kind: 'auth',
      user: { id: 'ada' },
      data: { action: 'reset', success: false, userId: 'ada' },
    });
    await harness.flush();
    expect(harness.security()).toHaveLength(1);
    expect(harness.security()[0]?.data).toMatchObject({
      rule: 'reset-storm',
      severity: 'low',
      userId: 'ada',
      count: 2,
    });
  });
});

function open(options: DetectionOptions) {
  const send = vi.fn<(event: TrackeurEvent) => void>();
  const plugin = detectionPlugin({
    bruteForce: disabled,
    spike401_403: disabled,
    spike500: disabled,
    routeScan: disabled,
    cooldownMs: 60_000,
    cleanupIntervalMs: 0,
    maxKeys: 100,
    ...options,
  });
  const trackeur = createTrackeur({
    transport: { name: 'memory', send },
    enrich: { enabled: false },
    plugins: [plugin],
  });
  return {
    plugin,
    trackeur,
    async flush() {
      await trackeur.flush();
    },
    security(): TrackeurSecurityEvent[] {
      const found: TrackeurSecurityEvent[] = [];
      for (const call of send.mock.calls) {
        const event = call[0];
        if (event?.kind === 'security') {
          found.push(event);
        }
      }
      return found;
    },
  };
}

let sequence = 0;

function exchange(
  trackeur: Trackeur,
  fields: {
    readonly ip: string;
    readonly path: string;
    readonly status: number;
    readonly userId?: string;
  },
): void {
  sequence += 1;
  const requestId = `req-${sequence}`;
  const user = fields.userId === undefined ? undefined : { id: fields.userId };
  trackeur.capture({
    kind: 'request',
    ...(user === undefined ? {} : { user }),
    data: {
      method: 'POST',
      path: fields.path,
      ip: fields.ip,
      requestId,
      ...(fields.userId === undefined ? {} : { userId: fields.userId }),
    },
  });
  trackeur.capture({
    kind: 'response',
    ...(user === undefined ? {} : { user }),
    data: {
      method: 'POST',
      path: fields.path,
      statusCode: fields.status,
      requestId,
      durationMs: 4,
    },
  });
}

function respond(trackeur: Trackeur, status: number, path = '/app'): void {
  trackeur.capture({
    kind: 'response',
    data: {
      method: 'GET',
      path,
      statusCode: status,
      durationMs: 4,
    },
  });
}
