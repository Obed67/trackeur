import type {
  SecuritySeverity,
  TrackeurEvent,
  TrackeurEventKind,
  TrackeurSecurityEvent,
} from '@trackeur/core';
import { openDatabase } from './database.js';
import { fromData } from './map.js';

export interface SqliteQuery {
  readonly from?: string;
  readonly to?: string;
  readonly userId?: string;
  readonly ip?: string;
  readonly status?: number;
  readonly type?: TrackeurEventKind;
  readonly route?: string;
  readonly limit?: number;
  readonly offset?: number;
}

export interface SqlitePeriod {
  readonly from?: string;
  readonly to?: string;
}

export interface SqliteStatusCount {
  readonly status: number;
  readonly count: number;
}

export interface SqliteStats {
  readonly requests: number;
  readonly errors: number;
  readonly byStatus: readonly SqliteStatusCount[];
}

export interface SqliteTimelineScope {
  readonly userId: string;
}

export interface SqliteIpTimelineScope {
  readonly ip: string;
}

export interface SqliteSecurityQuery {
  readonly from?: string;
  readonly to?: string;
  readonly severity?: SecuritySeverity;
}

export interface SqliteReader {
  query(filter?: SqliteQuery): readonly TrackeurEvent[];
  timeline(
    scope: SqliteTimelineScope | SqliteIpTimelineScope,
  ): readonly TrackeurEvent[];
  stats(period?: SqlitePeriod): SqliteStats;
  securityEvents(
    filter?: SqliteSecurityQuery,
  ): readonly TrackeurSecurityEvent[];
  close(): void;
}

const QUERY = `
  SELECT data FROM events
  WHERE (? IS NULL OR timestamp >= ?)
    AND (? IS NULL OR timestamp <= ?)
    AND (? IS NULL OR user_id = ?)
    AND (? IS NULL OR ip = ?)
    AND (? IS NULL OR status = ?)
    AND (? IS NULL OR type = ?)
    AND (? IS NULL OR route = ?)
  ORDER BY timestamp ASC, id ASC
  LIMIT ? OFFSET ?
`;

const BY_USER = `
  SELECT data FROM events
  WHERE user_id = ?
  ORDER BY timestamp ASC, id ASC
`;

const BY_IP = `
  SELECT data FROM events
  WHERE ip = ?
  ORDER BY timestamp ASC, id ASC
`;

const SECURITY = `
  SELECT data FROM events
  WHERE type = 'security'
    AND (? IS NULL OR timestamp >= ?)
    AND (? IS NULL OR timestamp <= ?)
    AND (? IS NULL OR json_extract(data, '$.data.severity') = ?)
  ORDER BY timestamp ASC, id ASC
`;

const COUNT_TYPE = `
  SELECT COUNT(*) AS count FROM events
  WHERE type = ?
    AND (? IS NULL OR timestamp >= ?)
    AND (? IS NULL OR timestamp <= ?)
`;

const COUNT_STATUS = `
  SELECT status AS status, COUNT(*) AS count FROM events
  WHERE type = 'response'
    AND status IS NOT NULL
    AND (? IS NULL OR timestamp >= ?)
    AND (? IS NULL OR timestamp <= ?)
  GROUP BY status
  ORDER BY status ASC
`;

export function createSqliteReader(filePath: string): SqliteReader {
  const db = openDatabase(filePath);
  const queryStatement = db.prepare(QUERY);
  const byUser = db.prepare(BY_USER);
  const byIp = db.prepare(BY_IP);
  const countType = db.prepare(COUNT_TYPE);
  const countStatus = db.prepare(COUNT_STATUS);
  const securityStatement = db.prepare(SECURITY);

  return {
    query(filter = {}) {
      const limit = whole(filter.limit, 100, 'limit');
      const offset = whole(filter.offset, 0, 'offset');
      const rows: unknown = queryStatement.all(
        nullable(filter.from),
        nullable(filter.from),
        nullable(filter.to),
        nullable(filter.to),
        nullable(filter.userId),
        nullable(filter.userId),
        nullable(filter.ip),
        nullable(filter.ip),
        filter.status ?? null,
        filter.status ?? null,
        nullable(filter.type),
        nullable(filter.type),
        nullable(filter.route),
        nullable(filter.route),
        limit,
        offset,
      );
      return eventsFrom(rows);
    },
    timeline(scope) {
      if ('userId' in scope) {
        return eventsFrom(byUser.all(scope.userId));
      }
      return eventsFrom(byIp.all(scope.ip));
    },
    stats(period = {}) {
      const from = nullable(period.from);
      const to = nullable(period.to);
      return {
        requests: readCount(countType.get('request', from, from, to, to)),
        errors: readCount(countType.get('error', from, from, to, to)),
        byStatus: readStatuses(countStatus.all(from, from, to, to)),
      };
    },
    securityEvents(filter = {}) {
      const rows: unknown = securityStatement.all(
        nullable(filter.from),
        nullable(filter.from),
        nullable(filter.to),
        nullable(filter.to),
        nullable(filter.severity),
        nullable(filter.severity),
      );
      return eventsFrom(rows).filter(
        (event): event is TrackeurSecurityEvent => event.kind === 'security',
      );
    },
    close() {
      db.close();
    },
  };
}

function eventsFrom(rows: unknown): TrackeurEvent[] {
  if (!Array.isArray(rows)) {
    return [];
  }
  const events: TrackeurEvent[] = [];
  for (const row of rows) {
    if (!isDataRow(row)) {
      throw new Error('Ligne SQLite illisible.');
    }
    events.push(fromData(row.data));
  }
  return events;
}

function readCount(row: unknown): number {
  if (!isCountRow(row)) {
    return 0;
  }
  return row.count;
}

function readStatuses(rows: unknown): SqliteStatusCount[] {
  if (!Array.isArray(rows)) {
    return [];
  }
  const counts: SqliteStatusCount[] = [];
  for (const row of rows) {
    if (!isStatusRow(row)) {
      throw new Error('Statistique SQLite illisible.');
    }
    counts.push({ status: row.status, count: row.count });
  }
  return counts;
}

function nullable(value: string | undefined): string | null {
  return value === undefined ? null : value;
}

function whole(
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

function isDataRow(value: unknown): value is { readonly data: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'data' in value &&
    typeof value.data === 'string'
  );
}

function isCountRow(value: unknown): value is { readonly count: number } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'count' in value &&
    typeof value.count === 'number'
  );
}

function isStatusRow(
  value: unknown,
): value is { readonly status: number; readonly count: number } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'status' in value &&
    'count' in value &&
    typeof value.status === 'number' &&
    typeof value.count === 'number'
  );
}
