<h1 align="center">@trackeur/sqlite</h1>
<p align="center">Stockage local des événements Trackeur. Aucun service externe.</p>
<p align="center">
  <img src="https://img.shields.io/badge/licence-MIT-green" alt="Licence MIT">
  <img src="https://img.shields.io/badge/node-%3E%3D20-339933" alt="Node.js 20 ou plus">
  <img src="https://img.shields.io/badge/version-0.1.0--alpha.0-blue" alt="Version 0.1.0-alpha.0">
</p>

Préversion `0.1.0-alpha.0`. Ce paquet est réservé à Node.js. Le cœur reste sans base.

## Sommaire

- [Installation](#installation)
- [Configuration](#configuration)
- [Exemple de requête](#exemple-de-requête)
- [Contribution](#contribution)
- [Licence](#licence)

## Installation

Prérequis : Node.js 20 ou plus récent.

```bash
npm install @trackeur/sqlite@alpha @trackeur/core@alpha
```

`@trackeur/core` est une peer dependency. Le masquage a lieu dans le cœur, avant `send` : la base reçoit l'événement déjà filtré.

## Configuration

`sqliteTransport` implémente le transport du cœur. La base est en mode WAL. Les écritures partent par lot, dans une transaction. `flush()` et `shutdown()` vident la file. `retentionDays` efface les événements plus anciens au démarrage, puis toutes les heures. Le minuteur n'empêche pas le processus de s'arrêter.

```ts
import { createTrackeur } from '@trackeur/core';
import { sqliteTransport } from '@trackeur/sqlite';

const storage = sqliteTransport({
  path: './data/trackeur.db',
  batchSize: 50,
  flushIntervalMs: 1000,
  retentionDays: 30,
});

const trackeur = createTrackeur({ transport: storage });

await storage.flush();
await storage.shutdown();
```

| Option            | Défaut | Rôle                                                         |
| ----------------- | ------ | ------------------------------------------------------------ |
| `path`            | —      | Fichier SQLite. Le dossier est créé s'il manque              |
| `batchSize`       | `50`   | Nombre d'événements par transaction                          |
| `flushIntervalMs` | `1000` | Délai maximum avant d'écrire un lot incomplet. `0` désactive |
| `retentionDays`   | absent | Supprime les événements plus anciens. Absent : aucune purge  |

La table `events` garde les colonnes utiles à l'enquête (`timestamp`, `type`, `user_id`, `ip`, `status`, `route`, …) et le JSON complet dans `data`. Les index couvrent `timestamp`, `user_id`, `ip`, `status` et `type`. Le schéma est versionné dans `_meta.schema_version`.

## Exemple de requête

`createSqliteReader` ne concatène aucun filtre dans le SQL : chaque valeur est un paramètre préparé.

```ts
import { createSqliteReader } from '@trackeur/sqlite';

const reader = createSqliteReader('./data/trackeur.db');

const failures = reader.query({
  type: 'response',
  status: 500,
  route: '/login',
  from: '2026-12-01T00:00:00.000Z',
  limit: 20,
});

const story = reader.timeline({ userId: 'ada' });
const overview = reader.stats({
  from: '2026-12-01T00:00:00.000Z',
  to: '2026-12-02T00:00:00.000Z',
});

reader.close();
```

`timeline({ ip })` suit une adresse. `stats` compte les requêtes, les erreurs, et les réponses par statut sur la période. `query({ type: 'security' })` et `securityEvents` lisent les détections. `severity` est un paramètre préparé.

```ts
const attacks = reader.securityEvents({
  severity: 'high',
  from: '2026-12-01T00:00:00.000Z',
});
```

## Contribution

Le développement se fait dans le monorepo [Trackeur](https://github.com/Obed67/trackeur).

```bash
pnpm install
pnpm --filter @trackeur/sqlite test
pnpm --filter @trackeur/sqlite build
```

Issues et pull requests : <https://github.com/Obed67/trackeur/issues>.

## Licence

[MIT](https://github.com/Obed67/trackeur/blob/main/LICENSE)
