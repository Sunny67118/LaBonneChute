# État d'avancement — à lire pour reprendre le projet

> **Rappel sécurité :** le dépôt GitHub `Sunny67118/LaBonneChute` est **PUBLIC** (vérifié le 9 décembre 2026). La consigne demande un dépôt **privé**. Le propriétaire doit changer la visibilité et activer Secret scanning et Push protection (voir `SECURITY.md`). L'audit de l'historique est dans `docs/AUDIT-SECRETS.md` : aucun secret trouvé.

## Complément n° 2 (branche `feat/ameliorations-2`) — en cours
- [x] **I1** :
  - audit des secrets (gitleaks, historique complet : propre) ;
  - `.gitignore` strict, `.env.example` sans valeurs ;
  - hook pre-commit et CI (gitleaks, `npm audit`, scan du bundle client, `test:security`) ;
  - CodeQL et Dependabot ;
  - `DEMO_MODE` (activé par défaut) ;
  - `npm run create-admin` ;
  - `SECURITY.md`.

Dernière mise à jour : 9 décembre 2026.

## Résumé
Le MVP complet est livré et fonctionne **sans aucune clé** (modes dégradés signalés sur `/statut`). Les vérifications suivantes passent :
- `npm run check` : lint, types, 37 tests unitaires et d'intégration ;
- `npm run test:e2e` : parcours A complet et navigation de toutes les pages pour les trois rôles.

**Dépôt distant :** `origin` = https://github.com/Sunny67118/LaBonneChute.git, branche `main`. Reprise sur un autre poste : `git clone https://github.com/Sunny67118/LaBonneChute.git`, puis suivre « Relancer » ci-dessous.

## Déploiement en ligne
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
`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `ANTHROPIC_API_KEY` (ou `ant auth login` en local), `RESEND_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`. En production, `APP_SECRET` et `CRON_SECRET` sont obligatoires.

## Bugs connus et points d'attention
- PGlite n'accepte qu'un processus : arrêter `npm run dev` avant `npm run db:reset`, sinon le serveur garde l'ancien état.
- Connecteur Trackdéchets en mode `api` : non implémenté (voir LIMITES.md).
- La reconnaissance photo Claude n'a pas été testée avec une vraie clé dans cet environnement : seul le mode dégradé a été exécuté. La sortie est validée par Zod ; en cas de refus ou d'erreur, l'application bascule en saisie guidée.
- Stripe n'a pas été testé avec de vraies clés de test ; le paiement simulé suit les mêmes étapes.

## Prochaine action exacte
1. Créer un compte Stripe en mode test et dérouler le § 4 du README (webhooks), puis rejouer le parcours A avec un vrai Checkout.
2. Faire valider les points de LIMITES.md § 1 (juriste, expert-comptable, facteurs ADEME).
