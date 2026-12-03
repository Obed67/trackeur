# @trackeur/core

## 0.1.0-alpha.0

### Minor Changes

- bd91379: Ajoute captureError pour normaliser les erreurs, une option pour les exceptions non gérées, et un middleware d'erreur Express qui relie l'erreur à la requête.
- c43169a: Ajoute un transport console qui affiche les événements en une ligne lisible ou en NDJSON, avec un niveau minimum et sans couleurs hors TTY ou quand NO_COLOR est défini.
- Première préversion : pipeline d'événements, masquage, transport console, adaptateur Node/Express.
- 10a7de7: Ajoute le requestId aux événements de requête et de réponse, et un middleware HTTP Node qui capture la requête, la réponse et les coupures client.
