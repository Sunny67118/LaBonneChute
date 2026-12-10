# Évaluation du modèle de prévision des flux (chantier L)

> **Données de démonstration.** Toutes les métriques ci-dessous sont calculées sur des séries **synthétiques** (`src/lib/forecast/synthetic.ts`) : 15 profils de flux × 3 graines. Elles vérifient que la chaîne de calcul fonctionne et comparent les méthodes entre elles ; **elles ne mesurent pas une performance réelle**, qui ne pourra être établie qu'avec des flux réels sur plusieurs mois.

Fichier généré par `npm run ml:eval` (ancrage 2026-12-07, 16 origines de test par flux, horizons 1, 4, 8, 12 semaines, durée 7.0 s). Ne pas modifier à la main.

## Protocole

- **Origine glissante** : pour chaque semaine t des 16 dernières semaines de chaque flux, chaque méthode ne voit que les semaines ≤ t et prévoit la quantité cumulée déposée sur les h semaines suivantes.
- **Pas de fuite** : le modèle ML est entraîné sur des origines dont la cible se termine avant la première origine de test.
- **Méthodes** : Référence naïve « même intervalle » ; Référence naïve « même période l'an dernier » ; Niveau 0 (statistiques) ; Niveau 1 (ML).
- **Métriques** : MAE relative (erreur absolue de la médiane / moyenne réalisée), perte pinball moyenne P10/P50/P90 (normalisée par le niveau du flux, plus bas = mieux), couverture réelle de l'intervalle P10–P90 (cible 70–90 %, nominal 80 %), biais de la médiane, calibration (part des réalisations sous P10 / P50 / P90, idéal 10 / 50 / 90 %).
- **Calibration des intervalles ML** : 12 origines placées avant la période de test (cibles entièrement observées avant elle) servent à choisir le plus petit facteur d'élargissement autour de la médiane qui couvre 80 % ; le modèle utilisé pour cette calibration est entraîné encore plus tôt. Facteurs obtenus : 1.30, 1.25, 1.20.
- Flux « ponctuels » et historiques trop courts : exclus (le produit affiche « données insuffisantes »).

## Résultats par horizon

| Horizon | Méthode | n | MAE relative | Pinball | Couverture P10–P90 | Biais | Calibration P10/P50/P90 |
|---|---|---|---|---|---|---|---|
| 1 sem. | Référence naïve « même intervalle » | 1134 | 55 % | 1.883 | — | +4 % | — |
| 1 sem. | Référence naïve « même période l'an dernier » | 1023 | 79 % | 1.944 | — | +19 % | — |
| 1 sem. | Niveau 0 (statistiques) | 1134 | 54 % | 0.931 | 92 % | -0 % | 3 % / 33 % / 95 % |
| 1 sem. | Niveau 1 (ML) | 1134 | 53 % | 0.572 | 85 % | -4 % | 5 % / 60 % / 90 % |
| 4 sem. | Référence naïve « même intervalle » | 1008 | 44 % | 0.931 | — | +10 % | — |
| 4 sem. | Référence naïve « même période l'an dernier » | 897 | 49 % | 1.027 | — | +18 % | — |
| 4 sem. | Niveau 0 (statistiques) | 1008 | 42 % | 0.495 | 76 % | +13 % | 16 % / 53 % / 92 % |
| 4 sem. | Niveau 1 (ML) | 1008 | 32 % | 0.236 | 80 % | +4 % | 11 % / 50 % / 91 % |
| 8 sem. | Référence naïve « même intervalle » | 840 | 45 % | 0.343 | — | +7 % | — |
| 8 sem. | Référence naïve « même période l'an dernier » | 729 | 42 % | 0.447 | — | +17 % | — |
| 8 sem. | Niveau 0 (statistiques) | 840 | 39 % | 0.241 | 68 % | +15 % | 20 % / 50 % / 88 % |
| 8 sem. | Niveau 1 (ML) | 840 | 30 % | 0.167 | 67 % | +10 % | 17 % / 54 % / 84 % |
| 12 sem. | Référence naïve « même intervalle » | 672 | 48 % | 0.315 | — | +3 % | — |
| 12 sem. | Référence naïve « même période l'an dernier » | 567 | 39 % | 0.369 | — | +16 % | — |
| 12 sem. | Niveau 0 (statistiques) | 672 | 37 % | 0.200 | 67 % | +16 % | 22 % / 50 % / 88 % |
| 12 sem. | Niveau 1 (ML) | 672 | 30 % | 0.158 | 68 % | +15 % | 19 % / 57 % / 86 % |

## Par profil de flux (horizon 4 semaines, perte pinball)

| Profil | Niveau 0 | ML | Meilleur |
|---|---|---|---|
| hebdomadaire | 0.045 | 0.055 | Niveau 0 |
| bimensuel | 0.071 | 0.091 | Niveau 0 |
| mensuel | 0.104 | 0.110 | Niveau 0 |
| saisonnier | 0.165 | 0.113 | ML |
| declin | 0.918 | 0.172 | ML |
| croissance | 0.172 | 0.109 | ML |
| erratique | 2.396 | 1.015 | ML |
| declare_non_tenu | 0.160 | 0.175 | Niveau 0 |
| rupture | 0.113 | 0.082 | ML |

## Choix par flux

Sur la période de test, le ML bat le niveau 0 (perte pinball) sur **18 flux sur 42**. En production, ce choix est refait à chaque entraînement sur les 8 dernières semaines : un flux n'utilise le ML que s'il l'a battu sur ses propres données récentes, sinon il garde le niveau 0.

## Lecture

- Tous horizons confondus : pinball niveau 0 = 0.518, ML = 0.310, référence naïve « même intervalle » = 0.978.
- Couverture P10–P90 : niveau 0 78 %, ML 76 %. Une couverture sous 70 % signifie des fourchettes trop étroites : l'interface les présente comme « 8 cas sur 10 » et cette affirmation doit être vérifiée sur données réelles avant d'être maintenue.
- Les références naïves ne donnent qu'un chiffre, sans fourchette : elles ne peuvent pas porter une probabilité de couverture.

## Paramètres

- GBM quantile : {"nTrees":120,"depth":3,"lr":0.08,"minLeaf":25,"subsample":0.7,"bins":32,"seed":7} ; un modèle par quantile (P10, P50, P90), cible = quantité cumulée / niveau du flux.
- 22 variables : horizon, lag1, lag2, lag3, lag4, moy4, moy12, volat12, depots4, depots12, sem_depuis_dernier, intervalle_median, cv_intervalle, anciennete, saison_sin, saison_cos, mois_cible, declare, tendance, an_dernier, sba, famille.
- Voir aussi docs/MODEL-CARD.md.
