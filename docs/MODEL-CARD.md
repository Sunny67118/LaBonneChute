# Fiche modèle — prévision des flux récurrents (radar d'approvisionnement)

| | |
|---|---|
| **Nom** | `quantile_gbm` (versions `gbm-AAAAMMJJhhmm`, registre `model_registry`) + niveau 0 `stats-v1` |
| **Code** | `src/lib/forecast/` (TypeScript, sans dépendance) ; tâches : `src/server/flow-jobs.ts` ; scripts : `/ml` |
| **Évaluation** | [docs/ML-EVAL.md](ML-EVAL.md), régénérée par `npm run ml:eval` |
| **Statut** | Prototype entraîné et évalué **uniquement sur données de démonstration (synthétiques)** |

## Objectif

Estimer, pour un flux de chutes récurrent (un vendeur × une matière × une désignation × une classe d'épaisseur),
la quantité qui sera **déposée sur la plateforme** dans les 1 à 12 prochaines semaines, sous forme de fourchette
(P10, P50, P90). Ces prévisions alimentent la couverture probabiliste du besoin d'un acheteur (niveau 2).

## Usage prévu

- Aider un acheteur à **anticiper** : probabilité de couvrir sa consommation, manque possible, date à laquelle
  commander de la matière neuve, dépendance à une source.
- Aider un vendeur à voir **comment les acheteurs perçoivent** la régularité de son flux.
- Prévisions **informatives**, affichées avec leur incertitude et la mention « sans engagement du vendeur ».

## Usage non prévu (à ne pas faire)

- Garantir un volume, réserver de la matière, fonder un contrat-cadre ou une pénalité (hors périmètre).
- Estimer la production ou l'activité d'une usine (les volumes exacts ne sont jamais montrés aux acheteurs).
- Noter un vendeur au-delà du score de régularité public, ou classer les vendeurs entre eux.
- Prévoir des prix.
- Utiliser les métriques de démonstration comme preuve de performance devant un client ou un jury.

## Données

- **Entrée** : série hebdomadaire par flux (`flow_observations`) calculée à partir des lots publiés et de leurs
  ventes (dépôts, kg, kg vendus, ventes sans litige, litiges, changement de fiche). Aucune donnée personnelle.
- **Démonstration** : 15 profils synthétiques (`synthetic.ts`) : hebdomadaire, bimensuel, mensuel, saisonnier,
  déclin, croissance, erratique, ponctuel, « déclaré mais non tenu », rupture de nuance. Graine fixe, étiquetés
  `demo = true` et « Données de démonstration » partout dans l'interface.
- **Biais de sélection connu** : la plateforme ne voit que les dépôts faits chez elle. Un vendeur qui vend aussi
  ailleurs paraîtra moins régulier qu'il ne l'est.

## Méthode

1. **Niveau 0** : processus de renouvellement (intervalle et quantité log-normaux), paramètres rapprochés de valeurs
   a priori par famille (3 pseudo-observations ; valeurs a priori « À VALIDER »), tendance amortie, simulation
   Monte-Carlo (graine dérivée de l'identifiant du flux). Score de régularité : formule publique sur 100
   (intervalles 35, volumes 20, ponctualité 15, ancienneté 10, stabilité de fiche 10, conformité 10).
2. **Niveau 1** : gradient boosting quantile (3 modèles : P10, P50, P90 ; 120 arbres de profondeur 3), global
   (tous flux), 22 variables (retards, moyennes, dispersion, intervalles, saisonnalité, déclaration du vendeur,
   tendance, même période l'an dernier, Croston/SBA, famille). Cible = quantité cumulée sur h semaines / niveau du
   flux. Sorties triées et croissantes en h. **Intervalles calibrés** hors échantillon, par horizon (facteur
   d'élargissement autour de la médiane pour couvrir 80 %).
3. **Choix par flux** : le ML n'est utilisé que si le flux a assez d'historique (12 semaines, 6 dépôts, réglables)
   **et** si le ML a battu le niveau 0 sur les 8 dernières semaines de **ce** flux. Sinon : niveau 0.
4. **Données insuffisantes** : flux ponctuel ou moins de 2 dépôts → aucun chiffre, mention « Données insuffisantes ».

## Métriques (données synthétiques)

Voir [ML-EVAL.md](ML-EVAL.md) pour le détail. En résumé, perte pinball tous horizons : ML ≈ 0,34, niveau 0 ≈ 0,52,
référence naïve ≈ 0,98. Couverture P10–P90 : ML 79–81 % selon l'horizon ; niveau 0 92 % à 1 semaine mais
67–68 % à 8–12 semaines (sous l'objectif de 70 %, à cause d'un biais à la hausse sur les flux en déclin).
**Ces chiffres ne disent rien de la performance sur des flux réels.**

## Limites et risques

- **Données réelles absentes** : seuils, valeurs a priori par famille et paramètres sont réglés sur un générateur
  synthétique écrit par l'équipe ; le modèle peut avoir appris le générateur plutôt que la réalité.
- Changements de régime (nouveau client du vendeur, arrêt d'une ligne) : détectés après coup seulement (anomalies
  « baisse brutale », « dépôt manquant », « changement de fiche »).
- Flux indépendants entre eux dans la couverture (pas de corrélation saisonnière commune modélisée).
- Part captable : valeur prudente par défaut (50 %, « À VALIDER ») tant que l'acheteur n'a pas d'historique.

## Confidentialité

Un acheteur ne voit jamais l'historique brut ni les volumes exacts d'un flux : catégorie, fourchette arrondie
(au moins 4 dépôts), fenêtre de prochain dépôt, tendance. Le vendeur peut réduire à « catégorie seule » ou
« non communiqué ». Dans la couverture, les sources peu documentées ou à visibilité réduite sont regroupées
(« Autres sources ») et les valeurs arrondies à 2 chiffres significatifs.

## Cycle de vie

Réentraînement tous les 28 jours (tâche quotidienne) ou à la demande (`/admin/radar`) ; chaque version est
enregistrée avec ses métriques ; activée seulement si elle bat le niveau 0 ; retour arrière en un clic ;
coupure totale par `FEATURE_FLOW_ML=off` ou le réglage `feature_flow_ml`. Journal : `ml_job_runs`.
