<h1 align="center">@trackeur/node</h1>
<p align="center">Adaptateur Node.js de Trackeur pour le HTTP natif et Express. La logique reste dans <code>@trackeur/core</code>.</p>
<p align="center">
  <img src="https://img.shields.io/badge/licence-MIT-green" alt="Licence MIT">
  <img src="https://img.shields.io/badge/node-%3E%3D20-339933" alt="Node.js 20 ou plus">
  <img src="https://img.shields.io/badge/version-0.1.0--alpha.0-blue" alt="Version 0.1.0-alpha.0">
</p>

Préversion `0.1.0-alpha.0`. Express n'est pas une dépendance : le middleware `(req, res, next)` suffit pour Express et Connect.

## Sommaire

- [Installation](#installation)
- [Utilisation](#utilisation)
- [Exemples](#exemples)
- [Identifier les utilisateurs](#identifier-les-utilisateurs)
- [Configuration](#configuration)
- [Contribution](#contribution)
- [Licence](#licence)

## Installation

Prérequis : Node.js 20 ou plus récent.

```bash
npm install @trackeur/node@alpha @trackeur/core@alpha
```

Express, si l'application l'utilise déjà :

```bash
npm install express
```

## Utilisation

`createNodeTrackeur` appelle `createTrackeur`. Le middleware capture la requête à l'entrée et la réponse sur `finish` ou `close`, sans attendre le transport et sans faire échouer la réponse.

```ts
import { consoleTransport } from '@trackeur/core';
import { createNodeTrackeur, trackeurMiddleware } from '@trackeur/node';
import express from 'express';

const trackeur = createNodeTrackeur({
  serviceName: 'api',
  transport: consoleTransport({ format: 'pretty' }),
});

const app = express();
app.use(trackeurMiddleware(trackeur, { trustProxy: false }));

app.get('/', (_req, res) => {
  res.status(200).json({ ok: true });
});
```

À l'entrée, l'événement `request` porte `method`, `path` (sans query string), `ip`, `userAgent` et `requestId`. L'identifiant vient de l'en-tête `x-request-id`, ou d'un UUID, et il est renvoyé dans la réponse.

À la fin, l'événement `response` porte `statusCode`, `durationMs` (`performance.now`) et le même `requestId`. Si la connexion se ferme avant la fin, `aborted` vaut `true`.

`/health` et `/favicon.ico` ne produisent aucun événement.

## Exemples

### HTTP natif

```ts
import { createServer } from 'node:http';
import { consoleTransport } from '@trackeur/core';
import { createNodeTrackeur, wrapHandler } from '@trackeur/node';

const trackeur = createNodeTrackeur({
  transport: consoleTransport({ format: 'pretty' }),
});

const server = createServer(
  wrapHandler(trackeur, (_req, res) => {
    res.statusCode = 200;
    res.end('ok');
  }),
);

server.listen(3000);
```

`wrapHandler` accepte les mêmes options que le middleware, en troisième argument.

### Erreurs Express

`trackeurErrorHandler` lit `x-request-id`, appelle `captureError`, puis `next(err)`. Il ne modifie pas la réponse : le handler suivant décide du statut.

```ts
import { trackeurErrorHandler, trackeurMiddleware } from '@trackeur/node';

app.use(trackeurMiddleware(trackeur));

app.get('/boom', () => {
  throw new Error('boom');
});

app.use(trackeurErrorHandler(trackeur));
app.use((err: unknown, _req, res, next) => {
  void next;
  const error = err instanceof Error ? err : new Error('internal error');
  res.status(500).json({ error: error.message });
});
```

Placez ce middleware après les routes, et avant celui qui envoie le corps d'erreur.

### Proxy

`trustProxy` est `false` : l'IP est `req.socket.remoteAddress`. À `true`, l'ordre est le premier saut de `x-forwarded-for`, puis `cf-connecting-ip`, puis `x-real-ip`. Le préfixe `::ffff:` est retiré.

```ts
app.use(trackeurMiddleware(trackeur, { trustProxy: true }));
```

## Identifier les utilisateurs

`createNodeTrackeur` isole chaque requête avec `AsyncLocalStorage`. Deux requêtes simultanées ne partagent pas leur utilisateur. `getUser` est appelé à l'entrée. S'il lève, la requête continue et l'erreur passe par `onError`.

`identify(req, user)` sert après l'authentification. La réponse et les erreurs suivantes portent ce nouvel utilisateur. `identify(req, null)` l'efface.

```ts
app.use(
  trackeurMiddleware(trackeur, {
    getUser(req) {
      const id = req.headers['x-user-id'];
      return typeof id === 'string' ? { id, email: `${id}@example.com` } : null;
    },
  }),
);

app.post('/login', (req, res) => {
  identify(req, { id: 'ada', email: 'ada@example.com', role: 'member' });
  res.status(200).json({ ok: true });
});
```

## Configuration

Options de `trackeurMiddleware` et de `wrapHandler`. Toutes sont optionnelles.

| Option         | Défaut                        | Rôle                                                                                                   |
| -------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------ |
| `ignorePaths`  | `['/health', '/favicon.ico']` | Chaînes (égalité exacte) ou `RegExp`. Remplace la liste par défaut. La query string n'est pas comparée |
| `captureQuery` | `false`                       | Garde la query string dans `path`                                                                      |
| `trustProxy`   | `false`                       | Lit les en-têtes de proxy décrits plus haut                                                            |
| `getUserId`    | absent                        | `(req) => string \| undefined`, ajouté à l'événement `request`                                         |
| `getUser`      | absent                        | `(req) => TrackeurUser \| null`, synchrone ou promesse. Posé sur chaque événement de la requête        |

La configuration du cœur (`transport`, `plugins`, `redact`, `captureUnhandled`, `onError`) se passe à `createNodeTrackeur`. Elle est décrite dans le README de [`@trackeur/core`](https://github.com/Obed67/trackeur/blob/main/packages/core/README.md).

À l'arrêt du processus :

```ts
await trackeur.shutdown();
server.close();
```

## Contribution

Le développement se fait dans le monorepo [Trackeur](https://github.com/Obed67/trackeur).

```powershell
pnpm install
pnpm --filter @trackeur/node test
pnpm --filter @trackeur/node build
```

Issues et pull requests : <https://github.com/Obed67/trackeur/issues>.

## Licence

[MIT](https://github.com/Obed67/trackeur/blob/main/LICENSE)
