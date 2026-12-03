# Exemple Next.js

Application privée pour essayer Trackeur en local. Elle n'est pas publiée.

Next.js 16. `proxy.ts` capture la requête, `app/api/users` capture la requête et la réponse, `app/boom` lève une erreur. `instrumentation.ts` reprend les erreurs de rendu.

## Lancer

Depuis la racine du dépôt :

```powershell
pnpm --filter @trackeur/example-next dev
```

Le port par défaut est 3000.

## Routes

Dans un autre terminal :

```powershell
(Invoke-WebRequest http://localhost:3000/).Content
(Invoke-WebRequest http://localhost:3000/api/users).Content
(Invoke-WebRequest http://localhost:3000/boom -SkipHttpErrorCheck).Content
```

`GET /api/users` répond 200. `GET /boom` lève : `withTrackeur` capture l'erreur puis la relance. La console du serveur affiche les événements.
