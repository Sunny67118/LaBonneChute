# État d'avancement — à lire pour reprendre le projet

> **Rappel sécurité :** le dépôt GitHub `Sunny67118/LaBonneChute` est **PUBLIC** (vérifié le 9 décembre 2026). La consigne demande un dépôt **privé**. Le propriétaire doit changer la visibilité et activer Secret scanning et Push protection (voir `SECURITY.md`). L'audit de l'historique est dans `docs/AUDIT-SECRETS.md` : aucun secret trouvé.

## Complément n° 5 (branche `feat/ml-premium-visuels`) — terminé, fusionné dans `main` et déployé le 10 décembre 2026
Consigne : « prompt5 - ML reserve Connecte, donnees demo et visuels publics.md ». Ordre : audit → N1 → O → N2/N3 → P1–P7 → documentation.
- [x] **N1** : prévisions réservées à Connecté, vérifiées côté serveur partout (403 `forecast_not_in_plan`), rétrogradation en fin de période avec données conservées, ligne « Prévisions d'approvisionnement et suivi des sources (IA) » sur `/tarifs`.
- [x] **N2** : aperçu verrouillé flouté (données de démo) et montée de formule en contexte.
- [x] **O** : jeu de démo étendu (`seed:demo-large`, ≈ 30 s), compte `connecte@demo`, évaluation ML sur 63 sources.
- [x] **N3** : vocabulaire simplifié, glossaire (migration `0017`), verdict, « Que faire maintenant ? », vue Simple/Détaillé, assistant en 3 questions, visite guidée, états vides, « Annuler » ; `docs/RECETTE-UX.md`.
- [x] **P1–P7** : illustrations SVG, accueil animé et 3 piliers, `/comment-ca-marche`, `/connecteur-erp` (migration `0018`, admin `/admin/connecteurs`), tutoriels illustrés, réemploi dans Déclarer, accessibilité (axe), tests visuels.
- Vérifications : `npm run check` (199 tests) ; e2e `visuels`, `ux`, `radar`, `pages` passés en local.
- Production : jeu de démo étendu chargé le 10 décembre 2026 (≈ 107 s, modèle réentraîné sur 63 sources) ; `connecte@demo` / `demo1234` disponible.
- À faire : trancher les deux points « À VALIDER » (Connecté ouvert à tous, frais de mise en service à l'activation).

## Complément n° 4 (branche `feat/fiche-matiere-et-flux`) — terminé, fusionné dans `main` et déployé
Consigne : « Prompt4 - fiche matiere et suivi des flux ML.md ». Ordre : audit → K → M → L → documentation.
- [x] **K1–K7** : moteur de fiche par définitions (migration `0014`), référentiels sourcés « À VALIDER », provenance, complétude, documents, garde-fou dangerosité, dépose en 6 étapes, modèles « Mes matières habituelles ».
- [x] **K8** : fiche lot (onglets, PDF versionné avec QR), filtres par spécifications, comparateur (4 lots), cahiers des charges acheteur et verdict, fiche figée à la commande, litige de conformité.
- [x] **K (portes d'entrée)** : modèle Excel par famille, import des colonnes de fiche, API v1 + OpenAPI 1.1.0 par famille ; page admin « Référentiels matières » (édition, CSV, journal).
- [x] **M** : remettre en vente (assistant, liste « à confirmer », photos et documents partagés par référence), duplication, sélection multiple, dépôt programmé non achetable avant la date, rappels hebdomadaires, export Excel des lots précédents, API `duplicate` / `republish` (migration `0015`).
- [x] **L** : flux récurrents (migration `0016`) rattachés à la publication et corrigeables, score de régularité public, prévision niveau 0 (statistiques) et niveau 1 (GBM quantile en TypeScript, intervalles calibrés), couverture des besoins acheteur (probabilité, manque, dépendance, sensibilité, scénarios, recommandations), confidentialité (vue acheteur agrégée, 3 niveaux de visibilité), alertes dédoublonnées, tâche quotidienne et réentraînement tous les 28 jours, registre de modèles et retour arrière (`/admin/radar`), 15 flux de démonstration, API `GET /api/v1/flows` (OpenAPI 1.2.0), `/ml`, `docs/MODEL-CARD.md`, `docs/ML-EVAL.md`.
  - Écrans : `/app/acheter/approvisionnement` (+ `/[id]`), `/app/acheter/sources/[flowId]`, `/app/vendre/flux` (+ `/[id]`), encart « Flux » sur la page d'un lot, `/admin/radar`, `/aide/radar`.
  - Critère non atteint (documenté dans LIMITES.md § 10) : couverture P10–P90 du niveau 0 à 8–12 semaines (67–68 %, cible 70–90 %) ; le ML calibré est à 79–81 %.
  - Comptes de démo : `acheteur@demo` (2 besoins, couverture), `vendeur@demo` (3 flux de démo), `admin@demo` (radar).

## Complément n° 2 (branche `feat/ameliorations-2`) — terminé, à fusionner dans `main`
Ordre suivi (§ J) : I1 → C0 → I2/I3 → C → D → F+A → H → G → E → B. Un commit par chantier, poussé.
- [x] **I1** : audit des secrets (historique propre), `.gitignore` strict, hook pre-commit et CI (gitleaks, `npm audit`, scan du bundle client, `test:security`), CodeQL, Dependabot, `DEMO_MODE` (activé par défaut), `npm run create-admin`, `SECURITY.md`.
- [x] **C0 + C** : cause du bug d'abonnement analysée ; source unique `getEntitlements`/`computeFees`, conditions figées à la commande, règles de bascule, webhooks Stripe idempotents.
- [x] **I2/I3** : CSP à nonce, verrouillage progressif, TOTP (obligatoire pour l'admin hors démo), sessions (rotation, inactivité, tous appareils), réauthentification, mots de passe 12+ et HIBP, SSRF, journal des clés API, `docs/MODELE-DE-MENACES.md`.
- [x] **D** : logo officiel partout (variante par thème, icônes PWA, Open Graph, e-mails, PDF), page `/design/marque`.
- [x] **F + A** : 1 à 8 photos par lot (règle appliquée dans l'interface, les actions, l'API et l'import), chaîne sharp (EXIF supprimé, WebP/AVIF, flou de chargement), gestion après publication, photos de démo générées.
- [x] **H** : analyse des photos par Gemini (testée avec une vraie clé : ~10 s, ~0,01 $), repli Claude puis saisie manuelle, cache, limites, page admin « IA », mentions CGU/confidentialité.
- [x] **G** : QR « Ouvrir sur mon téléphone » sur l'accueil, QR d'atelier sans jeton, aide à l'installation PWA.
- [x] **E** : menu profil admin, thème mémorisé par utilisateur, avertissement d'inactivité (30 min), formule forcée.
- [x] **B** : profils publics cliquables (tiroir, page `/organisations/[id]`), réactions emoji (interrogation 5 s).

Migrations ajoutées : `0006` à `0011`. Elles s'appliquent toutes seules au démarrage (`AUTO_MIGRATE=true`), y compris en production.

À faire par le propriétaire (impossible depuis ce poste) :
1. Passer le dépôt GitHub en **privé**, activer Secret scanning et Push protection.
2. **Régénérer la clé Gemini** (elle a transité dans une conversation), puis la renseigner dans Vercel : `GEMINI_API_KEY` (type *Sensitive*), `AI_PROVIDER=gemini`, `GEMINI_MODEL=gemini-3.5-flash`.
3. Activer la facturation Google (offre payante) : sur l'offre gratuite, Google peut utiliser les photos envoyées pour améliorer ses modèles.
4. Décider s'il faut réinitialiser les données de démo de production (photos générées, nouveau compte mixte).

Dernière mise à jour : 10 décembre 2026.

## Résumé
Le MVP complet est livré et fonctionne **sans aucune clé** (modes dégradés signalés sur `/statut`). Les vérifications suivantes passent :
- `npm run check` : lint, types, 95 tests unitaires, d'intégration et de sécurité ;
- `npm run test:e2e` : 21 scénarios (parcours A, toutes les pages par rôle, marque, photos, QR, admin, profils et réactions, sécurité).

**Dépôt distant :** `origin` = https://github.com/Sunny67118/LaBonneChute.git, branche `main`. Reprise sur un autre poste : `git clone https://github.com/Sunny67118/LaBonneChute.git`, puis suivre « Relancer » ci-dessous.

## Déploiement en ligne
- Données de démo enrichies (10 décembre 2026) : 80 entreprises, environ 170 lots en ligne, 136 ventes, plus de 100 avis. Comptes supplémentaires `client1@demo` à `client52@demo` (mot de passe `demo1234`).
- **URL : https://la-bonne-chute.vercel.app** (Vercel, projet `la-bonne-chute`, base Neon Postgres `la-bonne-chute-db`, région Francfort).
- Variables de production : `APP_SECRET`, `CRON_SECRET` (aléatoires), `AUTO_MIGRATE=true`, `AUTO_SEED=true`, `DEMO_MODE=true`, `NEXT_PUBLIC_APP_URL`. `DATABASE_URL` est fourni par l'intégration Neon.
- Les migrations et les données de démo sont appliquées par l'application au premier démarrage, sous verrou Postgres. Les fichiers (photos, PDF) sont stockés en base (table `stored_files`).
- Redéployer : `npx vercel deploy --prod`. Le dépôt GitHub n'est pas relié à Vercel (application GitHub de Vercel non installée), donc un push ne redéploie pas automatiquement.
- Le port 5432 est bloqué depuis le poste de développement : les commandes `db:*` ne peuvent pas viser Neon en local.

## Étapes du § 13
- [x] 1. Squelette Next.js, base (PGlite/Postgres), auth, organisations/rôles, RLS, design system
- [x] 2. Référentiels, moteur de prix, tests chiffrés
- [x] 3. Lots : photo (IA + mode dégradé), QR code, import Excel/CSV, API v1, clés, webhooks
- [x] 4. Catalogue, géographie (haversine), alertes, carte, matching assisté
- [x] 5. Transactions, Stripe Connect et Billing (simulés sans clé), machine d'états, libération des fonds
- [x] 6. Documents PDF, registre, certificat d'impact, page de vérification publique
- [x] 7. Messagerie, notation, litiges, notifications, cron
- [x] 8. Back-office : KPI, organisations, lots, transactions, litiges, matching, référentiels, régions, CRM prospects, audit, e-mails, textes légaux, exports CSV
- [x] 9. Seed, PWA, tests e2e, CI GitHub Actions, documentation

## Relancer
```bash
npm install
cp .env.example .env
npm run db:migrate && npm run db:seed    # ou npm run db:reset (serveur arrêté)
npm run dev                              # http://localhost:3000 — vendeur@demo / acheteur@demo / admin@demo, mot de passe demo1234
npm run check                            # lint + types + tests
npx playwright install chromium && npm run test:e2e
```

## Variables manquantes (modes dégradés actifs)
`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY` (ou `ant auth login` en local), `RESEND_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`. En production, `APP_SECRET` et `CRON_SECRET` sont obligatoires.

## Bugs connus et points d'attention
- PGlite n'accepte qu'un processus : arrêter `npm run dev` avant `npm run db:reset`, sinon le serveur garde l'ancien état.
- Connecteur Trackdéchets en mode `api` : non implémenté (voir LIMITES.md).
- L'analyse photo Gemini a été testée avec une vraie clé. Le repli Claude n'a été testé qu'avec des réponses simulées. La sortie est validée par Zod ; en cas d'erreur, l'application bascule en saisie guidée.
- Stripe n'a pas été testé avec de vraies clés de test ; le paiement simulé suit les mêmes étapes.

## Prochaine action exacte
- Fait le 10 décembre 2026 : branche `feat/fiche-matiere-et-flux` (K, M, L) fusionnée dans `main` (avance rapide) et déployée en production ; migrations 0014 à 0016 et flux de démonstration appliqués au premier démarrage (≈ 7,5 s) ; tests de bout en bout passés sur le site en ligne ; clause 10 des CGU (flux et prévisions) ajoutée depuis `/admin/textes`.
- Ensuite : faire valider les valeurs « À VALIDER » (part captable 50 %, valeurs a priori par famille, référentiels matières) et mesurer les prévisions sur les flux réels des pilotes.
0. Fusionner `feat/ameliorations-2` dans `main`, redéployer (`npx vercel deploy --prod`) et faire les 4 actions du propriétaire ci-dessus.
1. Créer un compte Stripe en mode test et dérouler le § 4 du README (webhooks), puis rejouer le parcours A avec un vrai Checkout.
2. Faire valider les points de LIMITES.md § 1 (juriste, expert-comptable, facteurs ADEME).

## Complément n° 6 — Chuti, l'assistant IA (10 décembre 2026, branche `feat/agent-chuti`)
- **Fait** (dans l'ordre du prompt) :
  - audit ;
  - personnage (SVG officiel, variantes, états) ;
  - base de connaissances (16 articles écrits, 6 générés, index hybride) et mode simplifié ;
  - bouton flottant, panneau, contexte de page, suggestions ;
  - outils, actions confirmées, garde-fous, conservation des données ;
  - Gemini en flux avec repli ;
  - finitions de l'interface (ancres, « Demander à Chuti », états vides, aperçu verrouillé, conseils dans le compte) ;
  - administration `/admin/agent` ;
  - tests (unitaires, intégration, e2e) et `agent:eval` ;
  - documentation (`docs/AGENT.md`).
- **Migration** : `0020_agent_chuti.sql` (la 0019 est restée libre).
- **Tests** : 64 tests agent (unitaires et intégration), 4 tests e2e (lancés sur le serveur de développement), `agent:eval` à 62/62 en mode simplifié. Suite complète : voir le dernier `npm run check`.
- **Testé avec la vraie clé Gemini** : quelques cas seulement (tarifs, isolement). Ils ont révélé la lenteur de la réflexion `low`, d'où le passage à `minimal`, et la limite de débit de la clé (voir LIMITES § 12).
- **Pas encore fait** : fusion dans `main` et déploiement (à décider par le propriétaire) ; relecture des 5 articles « à valider » ; évaluation complète avec le modèle sur une clé payante.
- **Prochaine action** : relire `docs/AGENT.md` et LIMITES § 12, puis fusionner `feat/agent-chuti` dans `main`. La migration 0020 s'applique au démarrage. Vérifier ensuite `/admin/agent` en production et lancer « Reconstruire l'index ».
