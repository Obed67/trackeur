import { createSqliteReader } from '@trackeur/sqlite';
import { databasePath } from './database-path.js';

const userId = process.argv[2]?.trim() ?? '';

if (userId.length === 0) {
  console.error(
    'Indiquez un identifiant : pnpm --filter @trackeur/example-express timeline <userId>',
  );
  process.exitCode = 1;
} else {
  const reader = createSqliteReader(databasePath);
  try {
    const events = reader.timeline({ userId });
    if (events.length === 0) {
      console.log(`Aucun événement pour ${userId}.`);
    }
    for (const event of events) {
      console.log(`${event.timestamp}\t${event.kind}\t${event.id}`);
    }
  } finally {
    reader.close();
  }
}
