<h1 align="center">@trackeur/next</h1>
<p align="center">Point d'entrée Next.js de Trackeur. Cette préversion crée une instance du cœur et n'ajoute pas encore d'adaptateur de framework.</p>
<p align="center">
  <img src="https://img.shields.io/badge/licence-MIT-green" alt="Licence MIT">
  <img src="https://img.shields.io/badge/node-%3E%3D20-339933" alt="Node.js 20 ou plus">
  <img src="https://img.shields.io/badge/version-0.1.0--alpha.0-blue" alt="Version 0.1.0-alpha.0">
</p>

Préversion `0.1.0-alpha.0`. Il n'y a pas encore de helper pour `proxy.ts` ni pour les route handlers. `createNextTrackeur` appelle `createTrackeur` et renvoie la même instance.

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
npm install @trackeur/next@alpha @trackeur/core@alpha
```

## Utilisation

```ts
import { consoleTransport } from '@trackeur/core';
import { createNextTrackeur } from '@trackeur/next';

const trackeur = createNextTrackeur({
  serviceName: 'web',
  transport: consoleTransport({ format: 'pretty' }),
});

trackeur.capture({
  kind: 'request',
  data: { method: 'GET', path: '/' },
});

await trackeur.flush();
```

Sans `transport`, `capture` ne fait rien. Les événements reçoivent un `id` et un `timestamp`, passent par les plugins `beforeSend`, puis par le masquage, avant `transport.send`.

## Exemples

### Erreur reliée à une requête

Le cœur sait normaliser une erreur. Le lien avec la requête se fait avec le contexte, en attendant un adaptateur Next.js :

```ts
trackeur.captureError(new Error('boom'), {
  requestId: 'req-1',
});
```

Le message et la stack sont masqués avant l'envoi. Une même erreur n'est capturée qu'une fois par seconde.

### Arrêt

```ts
await trackeur.shutdown();
```

`shutdown` ignore les captures suivantes et attend les envois en cours.

## Configuration

`createNextTrackeur` accepte la `Config` du cœur. Tout est optionnel.

| Option             | Rôle                                                                                                                       |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `serviceName`      | Nom du service                                                                                                             |
| `transport`        | Destination des événements. `consoleTransport` vient de `@trackeur/core`                                                   |
| `plugins`          | `beforeSend` peut modifier l'événement ou renvoyer `null` pour l'abandonner                                                |
| `onError`          | Erreurs de plugin ou de transport. Sinon, `console.warn`                                                                   |
| `redact`           | Clés et texte sensible. `password` et les jetons `Bearer` deviennent `[REDACTED]`                                          |
| `captureUnhandled` | `false` par défaut. Écoute `uncaughtException` et `unhandledRejection`, flush au plus 2 secondes, puis relance l'exception |

Le détail du pipeline, du transport console et du masquage est dans le README de [`@trackeur/core`](https://github.com/Obed67/trackeur/blob/main/packages/core/README.md).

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
