# Exemple Express

Application privée pour essayer Trackeur en local. Elle n'est pas publiée.

## Lancer

Depuis la racine du dépôt :

```powershell
pnpm --filter @trackeur/example-express dev
```

Le port par défaut est 3000. Pour en changer :

```powershell
$env:PORT = 4000
pnpm --filter @trackeur/example-express start
```

## Routes

Dans un autre terminal :

```powershell
(Invoke-WebRequest http://localhost:3000/).Content
(Invoke-WebRequest http://localhost:3000/api/users).Content
(Invoke-WebRequest http://localhost:3000/login -Method POST -ContentType 'application/json' -Body '{"email":"ada@example.com","password":"wrong"}' -SkipHttpErrorCheck).Content
(Invoke-WebRequest http://localhost:3000/boom -SkipHttpErrorCheck).Content
(Invoke-WebRequest http://localhost:3000/health).Content
```

`POST /login` renvoie 401 si le mot de passe n'est pas `secret`. Le corps passe par `redact` : `password` devient `[REDACTED]`. Avec le mot de passe `secret`, la route appelle `identify` et la réponse porte cet utilisateur. `GET /health` répond 200 et n'apparaît pas dans la console. `GET /boom` lève une erreur : `trackeurErrorHandler` la capture, puis la réponse est 500.

## Utilisateur

L'en-tête `x-user-id` remplit `getUser` sur chaque requête. Après une connexion réussie, `identify` remplace cet utilisateur pour la réponse et les erreurs suivantes.

```powershell
(Invoke-WebRequest http://localhost:3000/api/users -Headers @{ 'x-user-id' = 'ada' }).Content
(Invoke-WebRequest http://localhost:3000/login -Method POST -ContentType 'application/json' -Headers @{ 'x-user-id' = 'ada' } -Body '{"email":"ada@example.com","password":"secret"}').Content
```

## Géolocalisation

Sans base, l'exemple démarre quand même et laisse `client.geo` vide. Pour remplir le pays, la ville et l'ASN, placez les fichiers GeoLite2 dans `examples/express/data` :

```powershell
$env:MAXMIND_LICENSE_KEY = 'votre_cle'
pnpm --filter @trackeur/geoip exec trackeur-geoip-download --dir examples/express/data
```

Relancez ensuite l'exemple. This product includes GeoLite2 data created by MaxMind.

## Stockage local

Les événements partent aussi dans `examples/express/data/trackeur.db`. La console pretty reste affichée. Le fichier est ignoré par git.

Après quelques requêtes, la timeline d'un utilisateur :

```powershell
pnpm --filter @trackeur/example-express timeline ada
```

Arrêtez le serveur avec Ctrl+C : la file SQLite est vidée avant la fermeture.

## Détection

`detectionPlugin` est actif. Huit `401` sur `/login` depuis la même IP émettent `bruteForce`. Quatre `404` sur des chemins sensibles (`/.env`, `/wp-admin`, `/phpmyadmin`, …) émettent `routeScan`. Les deux événements partent dans la console et dans SQLite.

Le serveur doit déjà tourner :

```powershell
pwsh ./examples/express/scripts/simulate-attack.ps1
```
