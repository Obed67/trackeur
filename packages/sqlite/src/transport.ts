import type { TrackeurEvent, Transport } from '@trackeur/core';
import { openDatabase } from './database.js';
import { toRow, type EventRow } from './map.js';

const DEFAULT_BATCH_SIZE = 50;
const DEFAULT_FLUSH_INTERVAL_MS = 1000;
const RETENTION_INTERVAL_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface SqliteTransportOptions {
  readonly path: string;
  readonly batchSize?: number;
  readonly flushIntervalMs?: number;
  readonly retentionDays?: number;
}

export interface SqliteTransport extends Transport {
  flush(): Promise<void>;
  shutdown(): Promise<void>;
}

interface Waiter {
  resolve(): void;
  reject(error: unknown): void;
}

export function sqliteTransport(
  options: SqliteTransportOptions,
): SqliteTransport {
  const batchSize = positiveInt(
    options.batchSize,
    DEFAULT_BATCH_SIZE,
    'batchSize',
  );
  const flushIntervalMs = nonNegativeInt(
    options.flushIntervalMs,
    DEFAULT_FLUSH_INTERVAL_MS,
    'flushIntervalMs',
  );
  const retentionDays = options.retentionDays;
  if (
    retentionDays !== undefined &&
    (!Number.isFinite(retentionDays) || retentionDays < 0)
  ) {
    throw new Error('retentionDays doit être un nombre positif ou nul.');
  }

  const db = openDatabase(options.path);
  const insert = db.prepare(`
    INSERT INTO events (
      id, timestamp, type, level, method, route, status, duration_ms,
      ip, country, device, is_bot, user_id, message, data
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const writeMany = db.transaction((rows: readonly EventRow[]) => {
    for (const row of rows) {
      insert.run(
        row.id,
        row.timestamp,
        row.type,
        row.level,
        row.method,
        row.route,
        row.status,
        row.durationMs,
        row.ip,
        row.country,
        row.device,
        row.isBot,
        row.userId,
        row.message,
        row.data,
      );
    }
  });
  const purge = db.prepare('DELETE FROM events WHERE timestamp < ?');

  let queue: TrackeurEvent[] = [];
  let waiters: Waiter[] = [];
  let closed = false;
  let flushTimer: NodeJS.Timeout | undefined;
  let retentionTimer: NodeJS.Timeout | undefined;

  if (retentionDays !== undefined) {
    removeExpired(purge, retentionDays);
    retentionTimer = setInterval(() => {
      removeExpired(purge, retentionDays);
    }, RETENTION_INTERVAL_MS);
    retentionTimer.unref();
  }

  return {
    name: 'sqlite',
    send(event) {
      if (closed) {
        return Promise.resolve();
      }
      return new Promise((resolve, reject) => {
        queue.push(event);
        waiters.push({ resolve, reject });
        if (queue.length >= batchSize) {
          writeQueue();
          return;
        }
        schedule(flushIntervalMs);
      });
    },
    flush() {
      writeQueue();
      return Promise.resolve();
    },
    shutdown() {
      if (closed) {
        return Promise.resolve();
      }
      closed = true;
      if (retentionTimer !== undefined) {
        clearInterval(retentionTimer);
        retentionTimer = undefined;
      }
      writeQueue();
      db.close();
      return Promise.resolve();
    },
  };

  function schedule(intervalMs: number): void {
    if (intervalMs === 0 || flushTimer !== undefined) {
      return;
    }
    flushTimer = setTimeout(() => {
      flushTimer = undefined;
      writeQueue();
    }, intervalMs);
    flushTimer.unref();
  }

  function writeQueue(): void {
    if (flushTimer !== undefined) {
      clearTimeout(flushTimer);
      flushTimer = undefined;
    }
    if (queue.length === 0) {
      return;
    }

    const events = queue;
    const pending = waiters;
    queue = [];
    waiters = [];
    try {
      writeMany(events.map((event) => toRow(event)));
      for (const waiter of pending) {
        waiter.resolve();
      }
    } catch (error) {
      for (const waiter of pending) {
        waiter.reject(error);
      }
    }
  }
}

function removeExpired(
  purge: { run(cutoff: string): unknown },
  retentionDays: number,
): void {
  const cutoff = new Date(Date.now() - retentionDays * DAY_MS).toISOString();
  purge.run(cutoff);
}

function positiveInt(
  value: number | undefined,
  fallback: number,
  name: string,
): number {
  if (value === undefined) {
    return fallback;
  }
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} doit être un entier supérieur à zéro.`);
  }
  return value;
}

function nonNegativeInt(
  value: number | undefined,
  fallback: number,
  name: string,
): number {
  if (value === undefined) {
    return fallback;
  }
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${name} doit être un entier positif ou nul.`);
  }
  return value;
}
