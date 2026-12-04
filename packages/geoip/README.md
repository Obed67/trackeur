<h1 align="center">@trackeur/geoip</h1>
<p align="center">Géolocalisation locale pour Trackeur. Le cœur reste sans base ni appel réseau.</p>
<p align="center">
  <img src="https://img.shields.io/badge/licence-MIT-green" alt="Licence MIT">
  <img src="https://img.shields.io/badge/node-%3E%3D20-339933" alt="Node.js 20 ou plus">
  <img src="https://img.shields.io/badge/version-0.1.0--alpha.0-blue" alt="Version 0.1.0-alpha.0">
</p>

Préversion `0.1.0-alpha.0`. Ce paquet est réservé à Node.js : il lit des fichiers `.mmdb` sur le disque.

This product includes GeoLite2 data created by MaxMind.

## Sommaire

- [Installation](#installation)
- [Compte MaxMind](#compte-maxmind)
- [Utilisation](#utilisation)
- [Mise à jour](#mise-à-jour)
- [Attribution](#attribution)
- [Contribution](#contribution)
- [Licence](#licence)

## Installation

Prérequis : Node.js 20 ou plus récent.

```bash
npm install @trackeur/geoip@alpha @trackeur/core@alpha
```

## Compte MaxMind

1. Créez un compte gratuit : <https://www.maxmind.com/en/geolite2/signup>.
2. Dans le compte, générez une clé de licence GeoLite2.
3. Téléchargez les bases dans un dossier local. La clé reste dans l'environnement, jamais dans le dépôt.

```powershell
$env:MAXMIND_LICENSE_KEY = 'votre_cle'
npx trackeur-geoip-download --dir .\data
```

La commande écrit `GeoLite2-City.mmdb` et `GeoLite2-ASN.mmdb`. Ne commitez pas ces fichiers.

## Utilisation

`geoipPlugin` s'exécute après l'enrichissement. Une IP privée ou absente est ignorée. Si un fichier configuré manque, un seul avertissement part vers `onError` (ou `console.warn`) et `client.geo` reste vide.

```ts
import { consoleTransport, createTrackeur } from '@trackeur/core';
import { geoipPlugin } from '@trackeur/geoip';

const trackeur = createTrackeur({
  transport: consoleTransport({ format: 'pretty' }),
  plugins: [
    geoipPlugin({
      cityDbPath: './data/GeoLite2-City.mmdb',
      asnDbPath: './data/GeoLite2-ASN.mmdb',
      cacheSize: 10_000,
    }),
  ],
});
```

`asnDbPath` est optionnel. `cacheSize` est la taille du cache LRU, 10 000 par défaut. Le format pretty affiche le code pays et la ville, par exemple `BJ Cotonou`.

## Mise à jour

MaxMind publie GeoLite2 environ une fois par mois. Relancez la même commande pour remplacer les fichiers :

```powershell
$env:MAXMIND_LICENSE_KEY = 'votre_cle'
npx trackeur-geoip-download --dir .\data
```

Redémarrez ensuite le processus qui tient les bases ouvertes.

## Attribution

Si vous distribuez une application qui embarque GeoLite2, conservez cette mention :

This product includes GeoLite2 data created by MaxMind.

## Contribution

Le développement se fait dans le monorepo [Trackeur](https://github.com/Obed67/trackeur).

```bash
pnpm install
pnpm --filter @trackeur/geoip test
pnpm --filter @trackeur/geoip build
```

Les tests utilisent les petites bases du dépôt [MaxMind-DB](https://github.com/maxmind/MaxMind-DB/tree/main/test-data), pas une GeoLite2 de production.

Issues et pull requests : <https://github.com/Obed67/trackeur/issues>.

## Licence

[MIT](https://github.com/Obed67/trackeur/blob/main/LICENSE)
