import type { Database as SqliteDatabase } from 'better-sqlite3';

const VERSION_KEY = 'schema_version';

const MIGRATION_V1 = `
CREATE TABLE events (
  id TEXT PRIMARY KEY,
  timestamp TEXT NOT NULL,
  type TEXT NOT NULL,
  level TEXT,
  method TEXT,
  route TEXT,
  status INTEGER,
  duration_ms REAL,
  ip TEXT,
  country TEXT,
  device TEXT,
  is_bot INTEGER,
  user_id TEXT,
  message TEXT,
  data TEXT NOT NULL
);
CREATE INDEX events_timestamp ON events (timestamp);
CREATE INDEX events_user_id ON events (user_id);
CREATE INDEX events_ip ON events (ip);
CREATE INDEX events_status ON events (status);
CREATE INDEX events_type ON events (type);
`;

export function migrate(db: SqliteDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS _meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  const current = schemaVersion(db);
  if (current >= 1) {
    return;
  }

  const apply = db.transaction(() => {
    db.exec(MIGRATION_V1);
    db.prepare(
      `INSERT INTO _meta (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    ).run(VERSION_KEY, '1');
  });
  apply();
}

export function schemaVersion(db: SqliteDatabase): number {
  const row: unknown = db
    .prepare('SELECT value FROM _meta WHERE key = ?')
    .get(VERSION_KEY);
  if (!isVersionRow(row)) {
    return 0;
  }
  const version = Number(row.value);
  return Number.isInteger(version) && version >= 0 ? version : 0;
}

function isVersionRow(value: unknown): value is { readonly value: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'value' in value &&
    typeof value.value === 'string'
  );
}
