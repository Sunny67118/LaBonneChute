# Évaluation du modèle de prévision des flux (chantiers L et O)

> **Données de démonstration.** Toutes les métriques ci-dessous sont calculées sur des séries **synthétiques** (`src/lib/forecast/synthetic.ts`) : 63 flux (11 profils, jeu de démonstration étendu du chantier O, 24 mois) × 3 graines. Elles vérifient que la chaîne de calcul fonctionne et comparent les méthodes entre elles ; **elles ne mesurent pas une performance réelle**, qui ne pourra être établie qu'avec des flux réels sur plusieurs mois.

Fichier généré par `npm run ml:eval` (ancrage 2026-12-07, 16 origines de test par flux, horizons 1, 4, 8, 12 semaines, durée 54.5 s). Ne pas modifier à la main.

## Protocole

- **Origine glissante** : pour chaque semaine t des 16 dernières semaines de chaque flux, chaque méthode ne voit que les semaines ≤ t et prévoit la quantité cumulée déposée sur les h semaines suivantes.
- **Pas de fuite** : le modèle ML est entraîné sur des origines dont la cible se termine avant la première origine de test.
- **Méthodes** : Référence naïve « même intervalle » ; Référence naïve « même période l'an dernier » ; Niveau 0 (statistiques) ; Niveau 1 (ML).
- **Métriques** : MAE relative (erreur absolue de la médiane / moyenne réalisée), perte pinball moyenne P10/P50/P90 (normalisée par le niveau du flux, plus bas = mieux), couverture réelle de l'intervalle P10–P90 (cible 70–90 %, nominal 80 %), biais de la médiane, calibration (part des réalisations sous P10 / P50 / P90, idéal 10 / 50 / 90 %).
- **Calibration des intervalles ML** : 24 origines placées avant la période de test (cibles entièrement observées avant elle) servent à choisir le plus petit facteur d'élargissement autour de la médiane qui couvre 80 % ; le modèle utilisé pour cette calibration est entraîné encore plus tôt. Calibration par horizon (au moins 40 points, sinon valeur globale ; jamais décroissante). Facteurs obtenus (h = 1, 4, 8, 12) : 1.10/1.10/1.15/1.20 ; 1.25/1.40/1.50/1.50 ; 1.05/1.30/1.45/1.50.
- Flux « ponctuels » et historiques trop courts : exclus (le produit affiche « données insuffisantes »).

## Critères d'acceptation

| Critère | Résultat | Détail |
|---|---|---|
| 1. Sur les flux réguliers, le ML ou le niveau 0 bat la référence naïve (erreur absolue moyenne) | ✅ atteint | MAE meilleur modèle 271 kg contre 399 kg pour la meilleure référence naïve |
| 2. Couverture P10–P90 entre ≈ 70 % et 90 % | ML : ✅ atteint ; niveau 0 : ❌ **non atteint** | N0 1 sem. 92 %, ML 1 sem. 81 %, N0 4 sem. 79 %, ML 4 sem. 76 %, N0 8 sem. 75 %, ML 8 sem. 74 %, N0 12 sem. 73 %, ML 12 sem. 78 % |
| 3. Flux ponctuel ou données insuffisantes → « Données insuffisantes » | ✅ atteint | Vérifié par les tests (`tests/unit/forecast.test.ts`, `tests/integration/flows.test.ts` : flux « 316-ponctuel » sans aucun chiffre) |
| 4. Résultats reproductibles (graine fixée) | ✅ atteint | Deuxième exécution de la graine 2026 identique ligne à ligne |

Le critère 2 n'est pas atteint partout : niveau 0 à 1 sem. (92 % : fourchette trop large). Voir LIMITES.md.

## Résultats par horizon

| Horizon | Méthode | n | MAE relative | Pinball | Couverture P10–P90 | Biais | Calibration P10/P50/P90 |
|---|---|---|---|---|---|---|---|
| 1 sem. | Référence naïve « même intervalle » | 4941 | 58 % | 0.886 | — | +3 % | — |
| 1 sem. | Référence naïve « même période l'an dernier » | 4797 | 71 % | 0.906 | — | -7 % | — |
| 1 sem. | Niveau 0 (statistiques) | 4941 | 46 % | 0.575 | 92 % | -14 % | 4 % / 35 % / 95 % |
| 1 sem. | Niveau 1 (ML) | 4941 | 50 % | 0.430 | 81 % | -18 % | 6 % / 54 % / 87 % |
| 4 sem. | Référence naïve « même intervalle » | 4392 | 44 % | 0.509 | — | +9 % | — |
| 4 sem. | Référence naïve « même période l'an dernier » | 4248 | 42 % | 0.506 | — | -7 % | — |
| 4 sem. | Niveau 0 (statistiques) | 4392 | 34 % | 0.385 | 79 % | -6 % | 13 % / 49 % / 91 % |
| 4 sem. | Niveau 1 (ML) | 4392 | 31 % | 0.240 | 76 % | -10 % | 9 % / 43 % / 84 % |
| 8 sem. | Référence naïve « même intervalle » | 3660 | 43 % | 0.324 | — | +7 % | — |
| 8 sem. | Référence naïve « même période l'an dernier » | 3516 | 35 % | 0.339 | — | -7 % | — |
| 8 sem. | Niveau 0 (statistiques) | 3660 | 30 % | 0.306 | 75 % | -5 % | 15 % / 47 % / 89 % |
| 8 sem. | Niveau 1 (ML) | 3660 | 27 % | 0.166 | 74 % | -8 % | 7 % / 42 % / 81 % |
| 12 sem. | Référence naïve « même intervalle » | 2928 | 43 % | 0.307 | — | +4 % | — |
| 12 sem. | Référence naïve « même période l'an dernier » | 2790 | 30 % | 0.296 | — | -7 % | — |
| 12 sem. | Niveau 0 (statistiques) | 2928 | 28 % | 0.257 | 73 % | -4 % | 16 % / 47 % / 89 % |
| 12 sem. | Niveau 1 (ML) | 2928 | 26 % | 0.136 | 78 % | -7 % | 6 % / 43 % / 84 % |

## Par profil de flux (horizon 4 semaines, perte pinball)

| Profil | Niveau 0 | ML | Meilleur |
|---|---|---|---|
| hebdomadaire | 0.048 | 0.050 | Niveau 0 |
| bimensuel | 0.068 | 0.075 | Niveau 0 |
| mensuel | 0.110 | 0.113 | Niveau 0 |
| saisonnier | 0.157 | 0.130 | ML |
| declin | 1.891 | 0.217 | ML |
| croissance | 0.177 | 0.116 | ML |
| erratique | 1.807 | 1.485 | ML |
| declare_non_tenu | 0.176 | 0.176 | Niveau 0 |
| rupture | 0.123 | 0.060 | ML |
| interrompu | 0.061 | 0.155 | Niveau 0 |

## Choix par flux

Sur la période de test, le ML bat le niveau 0 (perte pinball) sur **79 flux sur 183**. En production, ce choix est refait à chaque entraînement sur les 8 dernières semaines : un flux n'utilise le ML que s'il l'a battu sur ses propres données récentes, sinon il garde le niveau 0.

## Lecture

- Tous horizons confondus : pinball niveau 0 = 0.402, ML = 0.263, référence naïve « même intervalle » = 0.546.
- Couverture P10–P90 : niveau 0 81 %, ML 78 %. Une couverture sous 70 % signifie des fourchettes trop étroites : l'interface les présente comme « 8 cas sur 10 » et cette affirmation doit être vérifiée sur données réelles avant d'être maintenue.
- Les références naïves ne donnent qu'un chiffre, sans fourchette : elles ne peuvent pas porter une probabilité de couverture.

## Paramètres

- GBM quantile : {"nTrees":120,"depth":3,"lr":0.08,"minLeaf":25,"subsample":0.7,"bins":32,"seed":7} ; un modèle par quantile (P10, P50, P90), cible = quantité cumulée / niveau du flux.
- 22 variables : horizon, lag1, lag2, lag3, lag4, moy4, moy12, volat12, depots4, depots12, sem_depuis_dernier, intervalle_median, cv_intervalle, anciennete, saison_sin, saison_cos, mois_cible, declare, tendance, an_dernier, sba, famille.
- Voir aussi docs/MODEL-CARD.md.
