<h1 align="center">@trackeur/core</h1>
<p align="center">Cœur de Trackeur : capturer des événements, les filtrer, les masquer, puis les envoyer. Aucun framework.</p>
<p align="center">
  <img src="https://img.shields.io/badge/licence-MIT-green" alt="Licence MIT">
  <img src="https://img.shields.io/badge/node-%3E%3D20-339933" alt="Node.js 20 ou plus">
  <img src="https://img.shields.io/badge/version-0.1.0--alpha.0-blue" alt="Version 0.1.0-alpha.0">
</p>

Préversion `0.1.0-alpha.0`. Le paquet publie l'ESM, le CJS et les types.

## Sommaire

- [Installation](#installation)
- [Utilisation](#utilisation)
- [Exemples](#exemples)
- [Configuration](#configuration)
- [Contribution](#contribution)
- [Licence](#licence)

## Installation

Prérequis : Node.js 20 ou plus récent.

```bash
npm install @trackeur/core@alpha
```

## Utilisation

Un transport reçoit les événements. Sans `transport`, `capture` ne fait rien.

```ts
import { consoleTransport, createTrackeur } from '@trackeur/core';

const trackeur = createTrackeur({
  serviceName: 'api',
  transport: consoleTransport({ format: 'pretty' }),
});

trackeur.capture({
  kind: 'request',
  data: { method: 'GET', path: '/users' },
});

await trackeur.flush();
await trackeur.shutdown();
```

Chaque événement reçoit un `id` (UUID) et un `timestamp` ISO. L'ordre du pipeline est : plugins `beforeSend`, masquage, puis `transport.send`.

Sortie pretty, sur une ligne :

```text
14:23:32 request GET /users
```

Les couleurs sont coupées hors TTY, ou quand `NO_COLOR` est défini.

## Exemples

### Masquer un secret

`redact` remplace les clés sensibles (`password`, `token`, `authorization`, `cookie`, etc.) par `[REDACTED]`, ainsi que les jetons `Bearer`, les JWT et les numéros de carte valides au sens de Luhn. Le pipeline l'applique avant l'envoi. On peut aussi l'appeler seul :

```ts
import { redact } from '@trackeur/core';

redact({ email: 'ada@example.com', password: 'secret' });
// { email: 'ada@example.com', password: '[REDACTED]' }
```

### Capturer une erreur

`captureError` accepte une `Error`, une chaîne, un objet ou une valeur primitive. Le message et la stack passent par le masquage. La chaîne `cause` est limitée à 5. La même erreur (nom, message, première ligne de stack) n'est envoyée qu'une fois par seconde.

```ts
trackeur.captureError(new Error('boom'), {
  requestId: 'req-1',
  userId: 'ada',
  tags: ['api'],
});
```

### Plugin

`beforeSend` peut modifier l'événement. `null` l'abandonne. `setup` est appelé une fois.

```ts
const trackeur = createTrackeur({
  transport: consoleTransport(),
  plugins: [
    {
      name: 'drop-health',
      beforeSend(event) {
        if (event.kind === 'request' && event.data?.path === '/health') {
          return null;
        }
        return event;
      },
    },
  ],
});
```

### Exceptions non gérées

`captureUnhandled` est `false` par défaut. Activé, Trackeur écoute `uncaughtException` et `unhandledRejection`, capture l'erreur, attend `flush` au plus 2 secondes, puis relance l'exception. `shutdown()` retire ces écouteurs.

```ts
const trackeur = createTrackeur({
  captureUnhandled: true,
  transport: consoleTransport(),
});
```

## Configuration

`createTrackeur` accepte une `Config` entièrement optionnelle.

| Option             | Rôle                                                                    |
| ------------------ | ----------------------------------------------------------------------- |
| `serviceName`      | Nom du service, conservé dans la config                                 |
| `transport`        | Destination. `send(event)` peut être synchrone ou renvoyer une promesse |
| `plugins`          | `setup`, puis `beforeSend` dans l'ordre du tableau                      |
| `onError`          | Reçoit les erreurs de plugin ou de transport. Sinon, `console.warn`     |
| `redact`           | `enabled`, `keys` ajoutées aux clés par défaut, `replacement`           |
| `captureUnhandled` | `false` par défaut                                                      |

`consoleTransport` :

| Option     | Défaut      | Rôle                                                           |
| ---------- | ----------- | -------------------------------------------------------------- |
| `format`   | `pretty`    | `pretty` ou `json` (NDJSON, une ligne par événement)           |
| `minLevel` | `log`       | Ignore ce qui est en dessous : `log`, `warn`, `error`          |
| `colors`   | automatique | `false` coupe les couleurs. `true` les force                   |
| `output`   | `console`   | Objet `{ log, warn, error }` remplaçable, utile dans les tests |

Niveaux pretty : `request`, `response` et `auth` vont sur `log`. Une sécurité `low` ou `medium` va sur `warn`. `error`, et une sécurité `high` ou `critical`, vont sur `error`.

Sortes d'événements : `request`, `response`, `error`, `auth`, `security`.

Méthodes de l'instance :

| Méthode                         | Rôle                                                                     |
| ------------------------------- | ------------------------------------------------------------------------ |
| `capture(input)`                | Envoie un événement sans attendre                                        |
| `captureError(error, context?)` | Normalise une erreur puis l'envoie                                       |
| `flush()`                       | Attend les envois en cours                                               |
| `shutdown()`                    | Ignore les captures suivantes, retire les écouteurs fatals, puis `flush` |

## Contribution

Le développement se fait dans le monorepo [Trackeur](https://github.com/Obed67/trackeur).

```powershell
pnpm install
pnpm --filter @trackeur/core test
pnpm --filter @trackeur/core build
```

Issues et pull requests : <https://github.com/Obed67/trackeur/issues>.

## Licence

[MIT](https://github.com/Obed67/trackeur/blob/main/LICENSE)
