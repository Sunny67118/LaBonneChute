---
id: api-points
titre: Points d'accès de l'API publique
public: anonyme
mise_a_jour: généré
liens: [/api/docs]
a_valider: false
---

# Points d'accès de l'API publique

## Points d'accès de l'API (version 1.3.0)
API réservée à la formule Connecté, authentifiée par clé.
- GET /lots : Lister mes lots
- POST /lots : Créer (et publier) un lot
- GET /lots/{id} : Détail d'un lot
- POST /lots/{id}/duplicate : Dupliquer un lot en brouillon (remise en vente à confirmer)
- POST /lots/{id}/republish : Remettre en vente et publier en un appel
- POST /lots/batch : Connecteur générique : pousser plusieurs lots (JSON ou CSV)
- GET /transactions : Lister mes ventes
- GET /flows : Lister mes sources régulières (flux) et, avec Connecté, leurs prévisions
