# /ml — prévision des flux récurrents (chantier L)

Le modèle vit **dans l'application** (TypeScript, `src/lib/forecast/`) : pas de service Python à héberger, pas de
dépendance native, entraînement en quelques secondes dans la tâche planifiée (`src/server/flow-jobs.ts`).
Ce dossier contient seulement les scripts hors ligne, exécutés avec `tsx` :

| Commande | Effet |
|---|---|
| `npm run ml:generate -- --seed 2026` | séries synthétiques → `ml/data/flux-synthetiques.csv` (non versionné) |
| `npm run ml:train -- --step 1` | entraîne le GBM quantile → `ml/out/model.json` (non versionné) |
| `npm run ml:eval` | backtest par origine glissante, ML vs niveau 0 vs références naïves → `docs/ML-EVAL.md` |

Toutes les données utilisées ici sont **synthétiques** (« Données de démonstration ») : aucune donnée réelle
n'est versionnée. Les métriques obtenues ne sont pas une performance réelle (voir `docs/MODEL-CARD.md`).

## Les trois niveaux

1. **Niveau 0 — statistiques** (`stats.ts`) : processus de renouvellement (intervalle et quantité log-normaux),
   rapprochés de valeurs a priori par famille tant que l'historique est court, simulation Monte-Carlo à graine fixe.
   Donne aussi le score de régularité (formule publique sur 100) et la fenêtre du prochain dépôt.
2. **Niveau 1 — ML** (`gbm.ts`, `ml.ts`) : gradient boosting quantile (P10/P50/P90) global, entraîné sur tous les
   flux, cible = quantité cumulée sur h semaines rapportée au niveau du flux. Utilisé pour un flux seulement s'il a
   assez d'historique (`ml_min_weeks`, `ml_min_deposits`) **et** s'il a battu le niveau 0 sur ses 8 dernières semaines.
3. **Niveau 2 — couverture** (`coverage.ts`) : simulation conjointe des sources d'un besoin acheteur, part captable,
   probabilité de couverture, manque P50/P90, dépendance (indice de Herfindahl–Hirschman), sensibilité.

## Cycle de vie du modèle

- Entraînement automatique tous les 28 jours (ou bouton « Réentraîner » dans `/admin/radar`).
- Chaque version est enregistrée dans `model_registry` avec ses métriques ; activée seulement si elle bat le
  niveau 0 en validation, sinon conservée comme « candidat ».
- Retour arrière : bouton « Activer » sur une version précédente ; coupure totale : `FEATURE_FLOW_ML=off` ou
  le réglage `feature_flow_ml` (statistiques seules).
