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

## Utilisateur

L'en-tête `x-user-id` alimente `getUser` dans `proxy.ts` et dans la route. La route appelle ensuite `identify`, ce qui ajoute `role` sur la réponse. `onRequestError` reprend le même utilisateur quand le `x-request-id` est connu.

```powershell
(Invoke-WebRequest http://localhost:3000/api/users -Headers @{ 'x-user-id' = 'ada' }).Content
```
