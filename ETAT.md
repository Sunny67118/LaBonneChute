# État d'avancement — à lire pour reprendre le projet

Dernière mise à jour : 9 décembre 2026.

## Résumé
Le MVP complet est livré et fonctionne **sans aucune clé** (modes dégradés signalés sur `/statut`). Les vérifications suivantes passent :
- `npm run check` : lint, types, 37 tests unitaires et d'intégration ;
- `npm run test:e2e` : parcours A complet et navigation de toutes les pages pour les trois rôles.

**Dépôt distant : non configuré.** L'URL du dépôt n'a pas été fournie (`[URL DU DÉPÔT GIT]` dans le prompt). Les commits sont **locaux uniquement**. Pour pousser :
```bash
git remote add origin <url> && git push -u origin main
```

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
1. Configurer le dépôt distant et pousser (`git push -u origin main`).
2. Créer un compte Stripe en mode test et dérouler le § 4 du README (webhooks), puis rejouer le parcours A avec un vrai Checkout.
3. Faire valider les points de LIMITES.md § 1 (juriste, expert-comptable, facteurs ADEME).
