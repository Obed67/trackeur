import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  createTrackeur,
  type SecuritySeverity,
  type TrackeurEvent,
} from '@trackeur/core';
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { createSqliteReader, sqliteTransport } from '../src/index.js';

const closers: Array<() => void> = [];

afterEach(() => {
  for (const close of closers.splice(0)) {
    close();
  }
});

describe('sqliteTransport', () => {
  it('écrit un lot puis le reste au flush', () => {
    const file = tempFile();
    const transport = sqliteTransport({
      path: file,
      batchSize: 2,
      flushIntervalMs: 0,
    });
    closers.push(() => {
      void transport.shutdown();
    });
    const reader = createSqliteReader(file);
    closers.push(() => reader.close());

    void transport.send(event('a', '2026-12-01T00:00:00.000Z', 'ada'));
    expect(reader.query()).toEqual([]);

    void transport.send(event('b', '2026-12-01T00:00:01.000Z', 'ada'));
    expect(reader.query().map((item) => item.id)).toEqual(['a', 'b']);

    void transport.send(event('c', '2026-12-01T00:00:02.000Z', 'ada'));
    expect(reader.query()).toHaveLength(2);
    void transport.flush();
    expect(reader.query().map((item) => item.id)).toEqual(['a', 'b', 'c']);
  });

  it('filtre query et trie la timeline', () => {
    const file = tempFile();
    const transport = sqliteTransport({
      path: file,
      batchSize: 10,
      flushIntervalMs: 0,
    });
    closers.push(() => {
      void transport.shutdown();
    });
    void transport.send(
      request('req-1', '2026-12-01T10:00:00.000Z', {
        userId: 'ada',
        ip: '203.0.113.10',
        route: '/login',
      }),
    );
    void transport.send(
      response('res-1', '2026-12-01T10:00:01.000Z', {
        route: '/login',
        status: 401,
      }),
    );
    void transport.send(
      response('res-2', '2026-12-01T10:00:02.000Z', {
        route: '/users',
        status: 200,
      }),
    );
    void transport.send(event('auth-1', '2026-12-01T09:00:00.000Z', 'grace'));
    void transport.flush();

    const reader = createSqliteReader(file);
    closers.push(() => reader.close());

    expect(reader.query({ userId: 'ada' }).map((item) => item.id)).toEqual([
      'req-1',
    ]);
    expect(
      reader.query({ status: 401, route: '/login' }).map((item) => item.id),
    ).toEqual(['res-1']);
    expect(
      reader
        .query({ type: 'response', from: '2026-12-01T10:00:02.000Z' })
        .map((item) => item.id),
    ).toEqual(['res-2']);
    expect(
      reader.query({ ip: '203.0.113.10', limit: 1, offset: 0 }),
    ).toHaveLength(1);
    expect(reader.timeline({ userId: 'ada' }).map((item) => item.id)).toEqual([
      'req-1',
    ]);
    expect(
      reader.timeline({ ip: '203.0.113.10' }).map((item) => item.id),
    ).toEqual(['req-1']);
    expect(reader.stats({ from: '2026-12-01T00:00:00.000Z' })).toEqual({
      requests: 1,
      errors: 0,
      byStatus: [
        { status: 200, count: 1 },
        { status: 401, count: 1 },
      ],
    });
  });

  it('purge seulement les événements plus anciens que retentionDays', () => {
    const file = tempFile();
    const first = sqliteTransport({
      path: file,
      batchSize: 10,
      flushIntervalMs: 0,
    });
    const old = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();
    const recent = new Date().toISOString();
    void first.send(event('old', old, 'ada'));
    void first.send(event('recent', recent, 'ada'));
    void first.shutdown();

    const second = sqliteTransport({
      path: file,
      batchSize: 10,
      flushIntervalMs: 0,
      retentionDays: 1,
    });
    closers.push(() => {
      void second.shutdown();
    });
    const reader = createSqliteReader(file);
    closers.push(() => reader.close());

    expect(reader.timeline({ userId: 'ada' }).map((item) => item.id)).toEqual([
      'recent',
    ]);
  });

  it('applique la migration une seule fois', () => {
    const file = tempFile();
    const transport = sqliteTransport({
      path: file,
      batchSize: 1,
      flushIntervalMs: 0,
    });
    void transport.send(event('kept', '2026-12-01T00:00:00.000Z', 'ada'));
    void transport.shutdown();

    const again = sqliteTransport({
      path: file,
      batchSize: 1,
      flushIntervalMs: 0,
    });
    void again.send(event('next', '2026-12-01T00:00:01.000Z', 'ada'));
    void again.shutdown();

    const raw = new Database(file);
    const version: unknown = raw
      .prepare('SELECT value FROM _meta WHERE key = ?')
      .get('schema_version');
    raw.close();

    expect(version).toEqual({ value: '1' });
    const reader = createSqliteReader(file);
    closers.push(() => reader.close());
    expect(reader.query().map((item) => item.id)).toEqual(['kept', 'next']);
  });

  it('traite un filtre malveillant comme une valeur, pas comme du SQL', () => {
    const file = tempFile();
    const transport = sqliteTransport({
      path: file,
      batchSize: 1,
      flushIntervalMs: 0,
    });
    closers.push(() => {
      void transport.shutdown();
    });
    void transport.send(event('safe', '2026-12-01T00:00:00.000Z', 'ada'));
    void transport.flush();

    const reader = createSqliteReader(file);
    closers.push(() => reader.close());
    const injected = `ada' OR 1=1; DROP TABLE events; --`;
    expect(reader.query({ userId: injected })).toEqual([]);
    expect(reader.timeline({ userId: injected })).toEqual([]);
    expect(reader.stats().requests).toBe(0);
    expect(reader.query().map((item) => item.id)).toEqual(['safe']);
  });

  it('shutdown écrit les événements encore en file', () => {
    const file = tempFile();
    const transport = sqliteTransport({
      path: file,
      batchSize: 100,
      flushIntervalMs: 0,
    });
    void transport.send(event('one', '2026-12-01T00:00:00.000Z', 'ada'));
    void transport.send(event('two', '2026-12-01T00:00:01.000Z', 'grace'));
    void transport.shutdown();

    const reader = createSqliteReader(file);
    closers.push(() => reader.close());
    expect(reader.query().map((item) => item.id)).toEqual(['one', 'two']);
  });

  it('stocke l’événement après le masquage du cœur', async () => {
    const file = tempFile();
    const transport = sqliteTransport({
      path: file,
      batchSize: 1,
      flushIntervalMs: 0,
    });
    closers.push(() => {
      void transport.shutdown();
    });
    const trackeur = createTrackeur({ transport });
    trackeur.capture({
      kind: 'auth',
      user: { id: 'ada', password: 'secret' },
      data: { action: 'login', userId: 'ada' },
    });
    await trackeur.flush();

    const reader = createSqliteReader(file);
    closers.push(() => reader.close());
    const stored = reader.timeline({ userId: 'ada' })[0];
    expect(JSON.stringify(stored)).not.toContain('secret');
    expect(stored?.user).toMatchObject({ id: 'ada', password: '[REDACTED]' });
  });
});

describe('securityEvents', () => {
  it('filtre le type security, la période et la gravité', () => {
    const file = tempFile();
    const transport = sqliteTransport({
      path: file,
      batchSize: 10,
      flushIntervalMs: 0,
    });
    closers.push(() => {
      void transport.shutdown();
    });
    void transport.send(security('s-low', '2026-12-01T00:00:00.000Z', 'low'));
    void transport.send(security('s-high', '2026-12-01T01:00:00.000Z', 'high'));
    void transport.send(
      security('s-later', '2026-12-02T00:00:00.000Z', 'high'),
    );
    void transport.send(event('auth-1', '2026-12-01T00:30:00.000Z', 'ada'));
    void transport.flush();

    const reader = createSqliteReader(file);
    closers.push(() => reader.close());

    expect(reader.query({ type: 'security' }).map((item) => item.id)).toEqual([
      's-low',
      's-high',
      's-later',
    ]);
    expect(
      reader
        .securityEvents({
          from: '2026-12-01T00:00:00.000Z',
          to: '2026-12-01T23:00:00.000Z',
          severity: 'high',
        })
        .map((item) => item.id),
    ).toEqual(['s-high']);
    expect(
      reader.securityEvents({ severity: 'low' }).map((item) => item.id),
    ).toEqual(['s-low']);
    expect(reader.query({ type: 'security' })).toHaveLength(3);
  });
});

function tempFile(): string {
  return path.join(
    mkdtempSync(path.join(tmpdir(), 'trackeur-sqlite-')),
    'events.db',
  );
}

function event(id: string, timestamp: string, userId: string): TrackeurEvent {
  return {
    id,
    timestamp,
    kind: 'auth',
    user: { id: userId },
    data: { action: 'login', userId },
  };
}

function request(
  id: string,
  timestamp: string,
  fields: {
    readonly userId: string;
    readonly ip: string;
    readonly route: string;
  },
): TrackeurEvent {
  return {
    id,
    timestamp,
    kind: 'request',
    user: { id: fields.userId },
    data: {
      method: 'POST',
      path: fields.route,
      ip: fields.ip,
      userId: fields.userId,
      country: 'Bénin',
      client: {
        isBot: false,
        device: { type: 'mobile', os: 'Android', browser: 'Chrome' },
        geo: { countryCode: 'BJ', city: 'Cotonou' },
      },
    },
  };
}

function security(
  id: string,
  timestamp: string,
  severity: SecuritySeverity,
): TrackeurEvent {
  return {
    id,
    timestamp,
    kind: 'security',
    user: { id: 'ada' },
    data: {
      attackType: 'bruteForce',
      rule: 'bruteForce',
      severity,
      ip: '203.0.113.10',
      userId: 'ada',
      count: 8,
      windowMs: 60_000,
      routes: ['/login'],
      eventIds: ['evt-1'],
    },
  };
}

function response(
  id: string,
  timestamp: string,
  fields: { readonly route: string; readonly status: number },
): TrackeurEvent {
  return {
    id,
    timestamp,
    kind: 'response',
    data: {
      method: 'POST',
      path: fields.route,
      statusCode: fields.status,
      durationMs: 12,
    },
  };
}
