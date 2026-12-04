<h1 align="center">@trackeur/next</h1>
<p align="center">Adaptateur Next.js de Trackeur pour l'App Router. La logique reste dans <code>@trackeur/core</code>.</p>
<p align="center">
  <img src="https://img.shields.io/badge/licence-MIT-green" alt="Licence MIT">
  <img src="https://img.shields.io/badge/node-%3E%3D20-339933" alt="Node.js 20 ou plus">
  <img src="https://img.shields.io/badge/next-%3E%3D15-black" alt="Next.js 15 ou plus">
  <img src="https://img.shields.io/badge/version-0.1.0--alpha.0-blue" alt="Version 0.1.0-alpha.0">
</p>

Préversion `0.1.0-alpha.0`. L'adaptateur vise Next.js 15 et 16. Il n'importe rien de `node:*` : `crypto.randomUUID` et `performance.now` suffisent, y compris si `middleware.ts` tourne encore sur l'Edge Runtime.

## Sommaire

- [Installation](#installation)
- [Utilisation](#utilisation)
- [Exemples](#exemples)
- [Identifier les utilisateurs](#identifier-les-utilisateurs)
- [Configuration](#configuration)
- [Contribution](#contribution)
- [Licence](#licence)

## Installation

Prérequis : Node.js 20 ou plus récent, et Next.js 15 ou plus récent.

```bash
npm install @trackeur/next@alpha @trackeur/core@alpha
```

## Utilisation

`createNextTrackeur` appelle `createTrackeur`. Trois helpers posent les événements. Aucun n'attend le transport.

```ts
import { consoleTransport } from '@trackeur/core';
import { createNextTrackeur } from '@trackeur/next';

export const trackeur = createNextTrackeur({
  serviceName: 'web',
  transport: consoleTransport({ format: 'pretty' }),
});
```

### Route handler

`withTrackeur` enveloppe un handler `app/**/route.ts`. À l'entrée, l'événement `request` porte `method`, `path` (sans query string), `ip`, `userAgent` et `requestId`. L'identifiant vient de `x-request-id`, ou d'un UUID, et il est renvoyé dans la réponse.

À la sortie, l'événement `response` porte `statusCode`, `durationMs` et le même `requestId`. Une erreur levée est envoyée à `captureError` avec ce `requestId`, puis relancée.

```ts
import { withTrackeur } from '@trackeur/next';
import { trackeur } from '../../../trackeur';

export const GET = withTrackeur(async () => {
  return Response.json({ ok: true });
}, trackeur);
```

### Proxy

`trackeurProxy` sert `proxy.ts` (Next.js 16). Le même handler peut être exporté depuis `middleware.ts` (Next.js 15). Il capture seulement `request`, pose `x-request-id` sur la réponse et le recopie vers la requête suivante. Il ne lit pas le statut.

```ts
// proxy.ts — Next.js 16
import { trackeurProxy } from '@trackeur/next';
import { trackeur } from './trackeur';

export const proxy = trackeurProxy(trackeur);
```

```ts
// middleware.ts — Next.js 15
import { trackeurProxy } from '@trackeur/next';
import { trackeur } from './trackeur';

export const middleware = trackeurProxy(trackeur);
```

La réponse renvoyée est un passage (`x-middleware-next`), le même effet que `NextResponse.next()`.

### Erreurs de rendu

`trackeurOnRequestError` s'exporte depuis `instrumentation.ts`. Next.js l'appelle pour les Server Components, les route handlers, les server actions et le proxy.

```ts
import { trackeurOnRequestError } from '@trackeur/next';
import { trackeur } from './trackeur';

export const onRequestError = trackeurOnRequestError(trackeur);
```

L'erreur est normalisée par le cœur. Le `requestId` est lu dans les en-têtes quand il est présent.

`/_next`, `/favicon.ico` et `/health` ne produisent aucun événement. L'IP est le premier saut de `x-forwarded-for`, sinon `x-real-ip`. Le préfixe `::ffff:` est retiré.

## Exemples

L'application privée du dépôt est dans [`examples/next`](https://github.com/Obed67/trackeur/blob/main/examples/next). Elle expose une route API, une route qui lève, et `proxy.ts`.

## Identifier les utilisateurs

`getUser` existe sur `withTrackeur` et sur `trackeurProxy`. Il peut renvoyer une promesse. S'il lève, la requête continue et l'erreur passe par `onError`.

`identify(request, user)` met à jour l'utilisateur pour la réponse, l'erreur de la route, et `onRequestError` quand le `x-request-id` est le même. `identify(request, null)` retire l'utilisateur de ces événements.

```ts
export const GET = withTrackeur(
  async (request) => {
    identify(request, { id: 'ada', email: 'ada@example.com', role: 'member' });
    return Response.json({ ok: true });
  },
  trackeur,
  {
    getUser: (request) => {
      const id = request.headers.get('x-user-id');
      return id === null ? null : { id, email: `${id}@example.com` };
    },
  },
);
```

## Configuration

Options de `withTrackeur` et de `trackeurProxy`. Toutes sont optionnelles.

| Option         | Défaut                                  | Rôle                                                                                                                 |
| -------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `ignorePaths`  | `['/_next', '/favicon.ico', '/health']` | Chaîne (chemin exact ou préfixe de segment) ou `RegExp`. Remplace la liste par défaut. La query n'est pas comparée   |
| `captureQuery` | `false`                                 | Garde la query string dans `path`                                                                                    |
| `getUserId`    | absent                                  | `(request) => string \| undefined`, ajouté à l'événement `request`                                                   |
| `getUser`      | absent                                  | `(request) => TrackeurUser \| null`, synchrone ou promesse. Reporté sur `onRequestError` si le `requestId` est connu |

`/_next` ignore aussi `/_next/static/...`. `/health` n'ignore pas `/healthcheck`.

La configuration du cœur (`transport`, `plugins`, `redact`, `captureUnhandled`, `onError`) se passe à `createNextTrackeur`. Elle est décrite dans le README de [`@trackeur/core`](https://github.com/Obed67/trackeur/blob/main/packages/core/README.md).

## Contribution

Le développement se fait dans le monorepo [Trackeur](https://github.com/Obed67/trackeur).

```powershell
pnpm install
pnpm --filter @trackeur/next test
pnpm --filter @trackeur/next build
```

Issues et pull requests : <https://github.com/Obed67/trackeur/issues>.

## Licence

[MIT](https://github.com/Obed67/trackeur/blob/main/LICENSE)
