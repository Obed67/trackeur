import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const dataDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../data',
);

export const databasePath = path.join(dataDir, 'trackeur.db');
