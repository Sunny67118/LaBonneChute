# Recette UX — Approvisionnement simplifié (Prompt 5, N3)

Objectif : un acheteur non technicien comprend sa situation **en 5 secondes** et agit **en 3 clics au plus**.
Les tests ci-dessous sont automatisés dans `tests/e2e/ux.spec.ts` (Playwright, profil mobile Pixel 7) ;
ils s'exécutent sur le jeu de démonstration étendu (`npm run seed:demo-large`, compte `connecte@demo`).

## 1. Test des 5 secondes

| Vérification | Automatisé |
|---|---|
| À l'ouverture d'un besoin, le verdict (`#verdict`) est visible **sans défiler** et en moins de 5 s | ✅ `toBeVisible({ timeout: 5000 })` + `toBeInViewport()` |
| Le verdict tient en **une phrase** (« … environ N chances sur 10 … ») | ✅ |
| Feu tricolore **+ icône + texte** : l'information ne repose jamais sur la couleur seule | ✅ (libellé « Couvert / À surveiller / Risque de manque / À compléter ») |
| « Que faire maintenant ? » propose **1 à 3 actions**, et **une seule** est mise en avant (bouton principal) | ✅ |

Protocole manuel complémentaire (5 personnes, sans explication) : montrer l'écran 5 secondes, le cacher, demander
« Votre besoin est-il couvert ? Que devez-vous faire ? ». Réussi si 4 personnes sur 5 répondent juste aux deux questions.

## 2. Test des 3 clics

| Parcours | Clics | Automatisé |
|---|---|---|
| Tableau de bord acheteur → verdict d'un besoin | 1 (encart « Mon approvisionnement ») | ✅ |
| Créer un besoin : modèle → « Continuer » → « Créer mon besoin » | 3 | ✅ |
| Ajouter une source compatible à un besoin | 1 (« Ajouter »), puis « Annuler » possible dans le message | ✅ |

## 3. Règles d'écran

| Règle | Où | Automatisé |
|---|---|---|
| Au plus **5 blocs** par écran | `[data-screen]` (liste et fiche d'un besoin) | ✅ |
| Un seul bouton principal ; actions secondaires repliées (« Plus d'actions ») | fiche d'un besoin | ✅ (bouton principal unique) |
| Au plus **3 cartes** ; le détail (dépendance, scénarios) est replié | fiche d'un besoin | revue visuelle |
| Mode **Simple / Détaillé** mémorisé (cookie `lbc_appro_vue`, 1 an) | liste et fiche | ✅ |
| Visite guidée en **4 étapes**, affichée une seule fois, relançable, fermée par Échap | fiche d'un besoin | ✅ |
| Bulles « ? » reliées au **glossaire** (`/aide/glossaire`) | fiche d'un besoin | ✅ |
| États vides utiles : aucun besoin → assistant en 3 questions ; aucune source → sources compatibles en un clic | liste et fiche | revue visuelle |
| Retour immédiat après une action (message animé) avec **« Annuler »** | ajout / retrait d'une source | ✅ |

## 4. Vocabulaire

| Avant | Après |
|---|---|
| Flux | Source régulière |
| Besoin | Mon besoin |
| P10 / P50 / P90 | Cas prudent / cas probable / cas favorable |
| Score de régularité | Fiabilité de la source |
| Fourchette 8 cas sur 10 | Entre le cas prudent et le cas favorable |

Les termes techniques restent visibles en petit dans le glossaire (« terme technique : P10 »), pour les utilisateurs avancés.

## 5. Accessibilité (rappel)

- Visite guidée : le voile laisse passer les clics, Échap ferme, le focus va sur la bulle, animations coupées si
  « réduire les animations » est activé.
- Bulles « ? » : élément `<details>` natif (clavier, lecteurs d'écran), libellé « Qu'est-ce que « … » ? ».
- Bascule Simple / Détaillé : boutons avec `aria-pressed`, fonctionne sans JavaScript.
