# Trackeur

Monorepo open source (MIT) pour un outil de traçage, d'observabilité et de
sécurité auto-hébergé. Ce dépôt pose le socle : types, fabrique minimale,
adaptateurs et stockage local SQLite. Les alertes et le mode enquête ne sont
pas encore implémentés.

## Paquets

| Dossier           | Nom npm            | Rôle                                                             |
| ----------------- | ------------------ | ---------------------------------------------------------------- |
| `packages/core`   | `@trackeur/core`   | Cœur agnostique, sans framework                                  |
| `packages/node`   | `@trackeur/node`   | Adaptateur Node.js (`http` natif et Express)                     |
| `packages/next`   | `@trackeur/next`   | Adaptateur Next.js (`proxy.ts`, route handlers, instrumentation) |
| `packages/geoip`  | `@trackeur/geoip`  | Lecture GeoLite2 locale (`client.geo`)                           |
| `packages/sqlite` | `@trackeur/sqlite` | Stockage local SQLite et lecture pour l'enquête                  |

Chaque paquet publie de l'ESM, du CJS et les types via le champ `exports`.

## Prérequis

- Node.js 20 ou plus récent (22, 24 et 26 compris)
- pnpm 10

## Commandes

```powershell
pnpm install
pnpm test
pnpm build
pnpm lint
```

Rien n'est publié sur npm depuis ce dépôt.
