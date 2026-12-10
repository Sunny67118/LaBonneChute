# La Bonne Chute

Place de marché locale des **chutes de production industrielles** (acier, inox, aluminium, bois, plastique…) en Alsace : une usine photographie sa benne, la chute est mise en vente en 30 secondes, une PME à moins de 50 km l'achète en paiement sécurisé, les documents sont générés automatiquement.

> Projet étudiant — tarifs, prix de référence, modèles juridiques et facteurs d'émission **à valider** (voir [LIMITES.md](LIMITES.md)). La Bonne Chute n'est ni entrepôt, ni transporteur, ni banque.

Nom de code interne : ReFlux.

## Démarrer en 5 commandes

```bash
git clone <url-du-depot> la-bonne-chute && cd la-bonne-chute
npm install
cp .env.example .env          # aucune clé n'est obligatoire en local
npm run db:migrate && npm run db:seed
npm run dev                   # http://localhost:3000
```

Comptes de démonstration (mot de passe `demo1234`, environnement de démo uniquement) :

| Compte | Rôle |
|---|---|
| `vendeur@demo` | Métallerie Kléber (démo), Strasbourg — vend ses chutes |
| `acheteur@demo` | Atelier Fabrik'Est (démo), Haguenau (~30 km) — achète |
| `admin@demo` | Équipe La Bonne Chute — back-office `/admin` |

La base locale est **PGlite** (Postgres embarqué, fichier `.data/pglite`) : rien à installer. Avec PGlite, les migrations et les données de démo s'appliquent aussi automatiquement au premier démarrage. Pour repartir de zéro : arrêter `npm run dev`, puis `npm run db:reset`.

Guide de démo de 3 minutes : [docs/DEMO.md](docs/DEMO.md).

## Modes dégradés (sans clés)

Chaque service externe est facultatif ; l'état réel est affiché sur `/statut`.

| Service | Sans clé | Avec clé |
|---|---|---|
| Base de données | PGlite local | Postgres / Supabase (`DATABASE_URL`) |
| Stockage photos et PDF | Disque local `.data/storage` | Supabase Storage (bucket privé) |
| Paiement | Bouton « Confirmer le paiement simulé » | Stripe Checkout + Connect (comptes Express) |
| Abonnements | Changement de formule simulé | Stripe Billing + portail client |
| Analyse des photos | Saisie manuelle guidée | Gemini (défaut), Claude en secours ; sortie validée par Zod, cache, limites, page admin « IA » |
| Recherche du catalogue | Mots-clés | Recherche intelligente par défaut, sans clé : modèle Hugging Face `multilingual-e5-small` exécuté sur le serveur (`SEMANTIC_SEARCH=off` pour désactiver) |
| E-mails | Console + `/admin/emails` (liens magiques lisibles) | Resend |
| SIRET / géocodage | API publiques gouvernementales (désactivables) | idem |
| Trackdéchets | Désactivé (facultatif pour les déchets non dangereux) | `simulation` ; `api` non implémenté |

## Commandes

| Commande | Rôle |
|---|---|
| `npm run dev` | Serveur de développement |
| `npm run check` | Lint + types + tests unitaires et d'intégration |
| `npm run test:e2e` | Parcours de bout en bout (Playwright, Chromium mobile ; `npx playwright install chromium` la première fois) |
| `npm run db:migrate` / `db:seed` / `db:reset` | Base de données (`db:reset` : PGlite uniquement, serveur arrêté) |
| `npm run cron` | Tâches planifiées (libération auto, expirations, relances, résumés) |
| `npm run seed:demo` / `seed:demo-large` | Données de démonstration ; `seed:demo-large` ajoute le jeu étendu (55 entreprises fictives, 48 sources, compte `connecte@demo` en formule Connecté). Aussi : `SEED_DEMO_LARGE=true` ou le bouton admin dans `/admin/radar` |
| `npm run illustrations:build` | Exporte les illustrations SVG dans `public/illustrations` |
| `npm run ml:eval` | Évaluation du modèle de prévision des flux (données synthétiques) → `docs/ML-EVAL.md` |
| `npm run ml:generate` / `ml:train` | Séries synthétiques et modèle local (voir `ml/README.md`) |
| `npm run build && npm start` | Production locale |

## Architecture

- **Next.js 16 (App Router)**, TypeScript strict, Tailwind 4, composants maison dans `src/components/ui.tsx`.
- `src/lib/` : logique pure testée (commissions, prix, géographie, impact, machine d'états).
- `src/server/` : accès base, services métier (lots, transactions, documents PDF, matching, facturation, IA, stockage).
- `src/app/` : pages, actions serveur (`src/app/actions`) et routes API (`src/app/api`).
- `supabase/migrations/` : schéma SQL, **seule source de vérité**, rejoué tel quel sur PGlite et sur Supabase.
- Tous les montants sont en **centimes**. Prix, commissions, rayon et seuils sont des données (`/admin/referentiels`), jamais du code.

Radar d'approvisionnement (flux récurrents) : `src/lib/forecast/` (logique pure : statistiques, ML, couverture, confidentialité), `src/server/flows.ts`, `supply.ts`, `flow-jobs.ts` ; écrans `/app/acheter/approvisionnement`, `/app/vendre/flux`, `/admin/radar`.

API publique : documentation OpenAPI sur `/api/docs` (JSON : `/api/openapi.json`), exemples dans [docs/api-examples.http](docs/api-examples.http).

## Déploiement Vercel + Supabase, pas à pas

1. **Supabase** : créer un projet (région UE).
   - SQL Editor → exécuter dans l'ordre `supabase/migrations/0001_init.sql` puis `0002_rls.sql` (ou `npm run db:migrate` avec `DATABASE_URL` renseigné).
   - Facultatif : `supabase/optional/postgis.sql` pour des index géographiques PostGIS.
   - Storage → créer un bucket **privé** `lbc-private`.
   - Récupérer la chaîne de connexion *pooler* (port 6543), l'URL du projet et la clé `service_role`.
2. **Vercel** : importer le dépôt, framework Next.js. Variables d'environnement :
   - `APP_SECRET` (32+ caractères aléatoires : `openssl rand -hex 32`), `NEXT_PUBLIC_APP_URL` (URL de production).
   - `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET`.
   - `CRON_SECRET` : Vercel Cron appelle `/api/cron` chaque jour (`vercel.json`).
   - Facultatif : `STRIPE_*`, `GEMINI_API_KEY` (+ `GEMINI_MODEL`, `AI_PROVIDER`), `ANTHROPIC_API_KEY`, `RESEND_API_KEY` + `EMAIL_FROM`, `TRACKDECHETS_MODE`.
   - Ne **pas** définir `DEMO_MODE` en production réelle et ne pas y lancer `db:seed` (comptes de démo).
3. **Premier administrateur** : s'inscrire, puis `update users set is_admin = true where email = '…';` dans Supabase.
4. **Stripe** :
   - Activer Connect (comptes Express, France).
   - Créer les produits/prix récurrents Volume et Connecté, puis coller leurs ID `price_…` dans `/admin/referentiels`.
   - Webhooks → endpoint `https://<domaine>/api/stripe/webhook`, événements : `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired`, `account.updated`, `customer.subscription.updated`, `customer.subscription.deleted`. Copier le secret de signature dans `STRIPE_WEBHOOK_SECRET`.
   - En local : `stripe listen --forward-to localhost:3000/api/stripe/webhook`.
5. **Analyse des photos (Gemini, par défaut)** — c'est vous qui saisissez la clé, jamais dans le dépôt ni dans une conversation :
   - Créer une clé sur Google AI Studio (de préférence sur un projet avec facturation activée : les conditions de l'offre payante excluent la réutilisation des données pour l'entraînement, voir LIMITES.md).
   - Vercel → Project → Settings → Environment Variables : `GEMINI_API_KEY` (type *Sensitive*, environnements Production et Preview), `AI_PROVIDER=gemini`, éventuellement `GEMINI_MODEL` (défaut `gemini-3.5-flash`) et `GEMINI_FALLBACK_MODEL` (défaut `gemini-flash-latest`). Redéployer.
   - En local : les mêmes lignes dans `.env.local` (ignoré par Git).
   - Ne jamais préfixer par `NEXT_PUBLIC_` : la clé serait envoyée aux navigateurs. Un test et `npm run scan:bundle` le vérifient.
   - Vérifier ensuite `/admin/ia` → « Tester avec une photo ». Limites et coûts : `AI_DAILY_LIMIT_PER_ORG`, `AI_MONTHLY_LIMIT_PER_ORG`, `AI_DAILY_GLOBAL_LIMIT`, `AI_MONTHLY_GLOBAL_LIMIT`, `AI_COST_*_PER_MTOK` (voir `.env.example`).
   - Clé compromise ou exposée : la supprimer dans Google AI Studio, en créer une nouvelle, la remplacer dans Vercel, redéployer.
   - **Claude (secours, facultatif)** : `ANTHROPIC_API_KEY` (en local, `ant auth login` suffit). Modèle par défaut `claude-opus-5-5`, modifiable par `ANTHROPIC_MODEL`. `AI_PROVIDER=claude` en fait le fournisseur principal ; `AI_PROVIDER=none` désactive l'analyse.
6. **Resend** : vérifier le domaine d'envoi, renseigner `RESEND_API_KEY` et `EMAIL_FROM`.

## Sécurité

- Les secrets passent uniquement par des variables d'environnement ; seul `.env.example` est versionné. Un hook pre-commit et la CI lancent gitleaks ; activer aussi Secret scanning et Push protection sur GitHub (voir [SECURITY.md](SECURITY.md)).
- La clé Gemini reste côté serveur : jamais `NEXT_PUBLIC_`, jamais journalisée, jamais renvoyée au navigateur (vérifié par `npm run test:security` et par le scan du bundle client).
- RLS est active sur toutes les tables ; les rôles `anon` et `authenticated` n'ont aucun accès direct. Tout passe par le serveur, qui contrôle l'organisation de chaque requête (voir [DECISIONS.md](DECISIONS.md)).
- Mots de passe hachés (bcrypt) et sessions stockées hachées (SHA-256).
- Contrôle d'origine (CSRF) sur les routes API et en-têtes de sécurité (dont une CSP).
- Limitation de débit, type des fichiers vérifié sur leur contenu et fichiers servis par URL signée à durée limitée.
- Clés API hachées et webhooks sortants signés (HMAC).
- Aucune donnée de carte ne transite par nos serveurs : le paiement se fait sur Stripe Checkout.

## Documentation

- [DECISIONS.md](DECISIONS.md) : hypothèses et choix techniques.
- [LIMITES.md](LIMITES.md) : ce qui reste à valider, ce qui est simulé.
- [ROADMAP.md](ROADMAP.md) : phases suivantes.
- [ETAT.md](ETAT.md) : état d'avancement pour reprendre le travail.
- [docs/DEMO.md](docs/DEMO.md) : guide de démo de 3 minutes.
- [docs/MODEL-CARD.md](docs/MODEL-CARD.md), [docs/ML-EVAL.md](docs/ML-EVAL.md), [ml/README.md](ml/README.md) : radar d'approvisionnement (flux récurrents, prévisions, modèle ML).
- [docs/RECETTE-UX.md](docs/RECETTE-UX.md) : recette de la simplification des écrans d'approvisionnement.
- Pages publiques : `/comment-ca-marche`, `/connecteur-erp`, `/aide/tutoriels`, `/aide/glossaire`, `/design/illustrations` (catalogue des illustrations).
- [SECURITY.md](SECURITY.md), [docs/AUDIT-SECRETS.md](docs/AUDIT-SECRETS.md), [docs/MODELE-DE-MENACES.md](docs/MODELE-DE-MENACES.md) : sécurité.

## Chuti, l'assistant IA

Le bouton flottant est présent sur tout le site. Chuti répond à partir de `/knowledge` et des données de l'utilisateur, propose des actions à confirmer et fonctionne sans clé, en mode simplifié. Documentation : [docs/AGENT.md](docs/AGENT.md). Administration : `/admin/agent`. Page publique : `/aide/chuti`.

- `npm run kb:build` : régénère la base de connaissances après une modification de `/knowledge` ou de `agent/system-prompt.md` (`-- --check` en CI).
- `npm run chuti:build` : régénère les composants du personnage à partir de `public/brand/mascotte/chuti.svg`.
- `npm run agent:eval` : évaluation sur 62 cas de référence (`-- --llm` pour utiliser le vrai modèle).
- Variables : `AGENT_PROVIDER`, `AGENT_MODEL`, `AGENT_DAILY_BUDGET`, `AGENT_RETENTION_DAYS`, `FEATURE_AGENT`, `SUPPORT_EMAIL` (voir `.env.example`). La clé `GEMINI_API_KEY` reste côté serveur.
