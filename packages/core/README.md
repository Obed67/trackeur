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
- [Identifier les utilisateurs](#identifier-les-utilisateurs)
- [Détection d'attaques](#détection-dattaques)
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

Chaque événement reçoit un `id` (UUID) et un `timestamp` ISO. L'ordre du pipeline est : plugins `beforeSend`, enrichissement, plugins `after-enrich`, masquage, puis `transport.send`.

Sortie pretty, sur une ligne. L'appareil, puis le pays et la ville, s'ajoutent quand ils sont connus :

```text
14:23:32 request GET /users
14:23:32 request GET /users mobile Android Chrome
14:23:32 request GET /users mobile Android Chrome BJ Cotonou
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

### IP et appareil

`enrich` est actif sans configuration. Sur un événement `request` qui a une `ip` ou un `userAgent`, il ajoute `client` : version d'IP, adresse privée, appareil (`desktop`, `mobile`, `tablet`, `bot`, `unknown`), système, navigateur et `isBot`. L'IP d'origine reste en clair. `anonymizeIp` met le dernier octet IPv4 à 0, ou tronque l'IPv6 en /48, dans `client.ipAnonymized`. `client.geo` (`country`, `countryCode`, `city`, `asn`) est rempli par [`@trackeur/geoip`](https://github.com/Obed67/trackeur/blob/main/packages/geoip/README.md), pas par le cœur. Le format pretty ajoute le code pays et la ville, par exemple `BJ Cotonou`.

`::ffff:203.0.113.8` est lu comme l'IPv4 `203.0.113.8`. Les plages privées couvrent RFC 1918, loopback, link-local et le CGNAT `100.64.0.0/10`, plus `fc00::/7` et `fe80::/10`.

```ts
const trackeur = createTrackeur({
  transport: consoleTransport({ format: 'pretty' }),
  enrich: { anonymizeIp: true },
});
```

`enrich: { enabled: false }` retire le plugin.

### Plugin

`beforeSend` peut modifier l'événement. `null` l'abandonne. `setup` est appelé une fois. Les plugins passent avant `enrich`, sauf `stage: 'after-enrich'`, qui voit déjà `client`.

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

## Identifier les utilisateurs

`setUser` pose l'utilisateur du scope courant. `capture` et `captureError` le recopient sur l'événement. `setUser(null)` l'efface. `withScope` et `runWithScope` ouvrent un scope vide, puis restaurent le précédent. Le stockage par défaut est global, sans API Node : un adaptateur peut fournir `scopeStorage`.

```ts
trackeur.setUser({ id: 'ada', email: 'ada@example.com', role: 'admin' });
trackeur.capture({ kind: 'request', data: { path: '/users' } });

trackeur.withScope(() => {
  trackeur.setUser({ id: 'grace' });
  trackeur.captureError(new Error('boom'));
});
```

`user.hashEmail` remplace `email` par un SHA-256 (Web Crypto) avant les plugins. `user.fields` est la liste blanche des champs gardés ; `id` reste toujours. Le masquage s'applique aussi à `user`, donc une clé `password` devient `[REDACTED]`.

```ts
const trackeur = createTrackeur({
  transport: consoleTransport(),
  user: { hashEmail: true, fields: ['email', 'role'] },
});
```

## Détection d'attaques

`detectionPlugin` compte des événements en mémoire, par IP ou pour toute l'application, et émet un événement `security` quand un seuil est atteint. Cet événement suit le pipeline : plugins, masquage, transport. Une même règle et une même clé restent silencieuses pendant `cooldownMs`.

La réponse porte le statut, la requête porte l'IP. Le plugin les relie par `requestId`. Les fenêtres sont des `Map` bornées par `maxKeys`. Un minuteur les nettoie ; sur Node il n'empêche pas le processus de s'arrêter.

```ts
import {
  consoleTransport,
  createTrackeur,
  detectionPlugin,
} from '@trackeur/core';

const trackeur = createTrackeur({
  transport: consoleTransport(),
  plugins: [detectionPlugin()],
});
```

| Règle          | Défaut                          | Gravité  | Clé                                    |
| -------------- | ------------------------------- | -------- | -------------------------------------- |
| `bruteForce`   | 8 réponses 401 en 60 s          | `high`   | IP, sur `/login`, `/auth`, `/signin`   |
| `spike401_403` | 40 réponses 401 ou 403 en 60 s  | `medium` | toute l'application                    |
| `spike500`     | 20 réponses 5xx en 60 s         | `high`   | toute l'application                    |
| `routeScan`    | 4 chemins 404 distincts en 60 s | `high`   | IP, sur une liste de chemins sensibles |

`bruteForce.patterns` remplace les motifs de login. `routeScan.paths` remplace les chemins sensibles (`/.env`, `/wp-admin`, `/phpmyadmin`, …). Chaque règle accepte `enabled`, `threshold`, `windowMs` et `severity`. `cooldownMs` vaut 5 minutes. `maxKeys` vaut 5000.

L'événement `security` contient `rule`, `severity`, `ip`, `userId`, `count`, `windowMs`, `routes` et `eventIds`. `attackType` reprend le nom de la règle, pour la console.

Règle personnelle : `match` décide si l'événement compte, `key` choisit le compteur. `null` ignore l'événement.

```ts
detectionPlugin({
  rules: [
    {
      name: 'reset-storm',
      severity: 'low',
      threshold: 5,
      windowMs: 120_000,
      match: (event) =>
        event.kind === 'auth' &&
        event.data?.action === 'reset' &&
        event.data.success === false,
      key: (event) => event.user?.id ?? null,
    },
  ],
});
```

## Configuration

`createTrackeur` accepte une `Config` entièrement optionnelle.

| Option             | Rôle                                                                    |
| ------------------ | ----------------------------------------------------------------------- |
| `serviceName`      | Nom du service, conservé dans la config                                 |
| `transport`        | Destination. `send(event)` peut être synchrone ou renvoyer une promesse |
| `plugins`          | `setup`, puis `beforeSend` dans l'ordre du tableau, avant `enrich`      |
| `onError`          | Reçoit les erreurs de plugin ou de transport. Sinon, `console.warn`     |
| `redact`           | `enabled`, `keys` ajoutées aux clés par défaut, `replacement`           |
| `captureUnhandled` | `false` par défaut                                                      |
| `enrich`           | `enabled` vrai par défaut. `anonymizeIp` faux. Ajoute `client`          |
| `user`             | `hashEmail` faux. `fields` absent : tous les champs. `id` est gardé     |
| `scopeStorage`     | Stockage du scope. Défaut : un scope global, compatible edge            |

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
| `capture(input)`                | Envoie un événement sans attendre, avec l'utilisateur du scope           |
| `captureError(error, context?)` | Normalise une erreur. `context.user` remplace celui du scope             |
| `setUser(user)`                 | Pose ou efface (`null`) l'utilisateur du scope courant                   |
| `withScope(fn)`                 | Exécute `fn` dans un scope vide. `runWithScope` fait la même chose       |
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
