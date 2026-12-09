# Décisions et hypothèses

Décisions prises sans validation préalable, comme demandé par le cahier des charges. Chacune peut être revue.

## Infrastructure

| # | Décision | Raison |
|---|---|---|
| D1 | **PGlite** (Postgres compilé en WebAssembly) en local ; Postgres/Supabase dès que `DATABASE_URL` est renseigné. | Le poste de développement n'a ni Docker ni Postgres. Le cahier des charges exige une app qui tourne sans clé. Le même SQL tourne partout. |
| D2 | Migrations SQL brutes dans `supabase/migrations/`, appliquées par `scripts/db.ts` ou par Supabase. Pas d'ORM. | Une seule source de vérité, lisible, rejouable. |
| D3 | Distance calculée par une fonction SQL **haversine** `distance_km()` plutôt que PostGIS. `supabase/optional/postgis.sql` est fourni pour passer à PostGIS. | PostGIS n'existe pas dans PGlite. Haversine est exact à moins de 0,5 % à 50 km. Avec des milliers de lots, un filtre par boîte englobante suffit. PostGIS s'impose au-delà (voir ROADMAP). |
| D4 | **Authentification maison** : e-mail + mot de passe (bcrypt), liens magiques, session en cookie httpOnly et jeton stocké haché. Supabase Auth n'est pas utilisé. | Fonctionne sans Supabase en local, sans service externe. Supabase Auth reste branchable plus tard. |
| D5 | **RLS activée sur toutes les tables, sans aucune politique** pour `anon` et `authenticated` (accès révoqué). L'autorisation se fait côté serveur : chaque requête filtre par organisation active (`requireOrg`, `requireApiOrg`). | Le client ne parle jamais directement à la base. Une fuite de la clé `anon` ne donne accès à rien. C'est un « RLS en défense en profondeur ». La règle métier est testée dans le code applicatif. |
| D6 | Stockage des fichiers : disque local, ou bucket **privé** Supabase. Fichiers servis par `/api/files/…` avec une signature HMAC qui expire. | Pas d'URL publique pour les photos et les documents. |
| D7 | `cacheComponents` désactivé, rendu dynamique. | Toutes les pages dépendent de la session. La simplicité est préférée à l'optimisation à ce stade. |
| D8 | Composants d'interface écrits à la main dans le style shadcn (`src/components/ui.tsx`), sans le CLI shadcn. | Moins de dépendances. Le style reste cohérent avec la charte (acier, vert, orange). |
| D9 | E-mails en gabarits HTML simples (`emailLayout`), sans React Email. | Moins de dépendances. Sans clé Resend, les e-mails sont visibles dans `/admin/emails`. |
| D10 | Logo typographique provisoire (`public/brand/logo_la_bonne_chute.svg`). | Le logo définitif n'a pas été fourni. |
| D11 | Tâches planifiées : une route `/api/cron` protégée par `CRON_SECRET` (Vercel Cron, quotidien) et `npm run cron` en local. | Pas d'infrastructure de file d'attente au démarrage. |

## Paiement et facturation

| # | Décision | Raison |
|---|---|---|
| P1 | Stripe Connect en **« charges et virements séparés »**, avec des comptes connectés Express. L'acheteur paie sur Stripe Checkout. Le virement au vendeur (`transfer`) n'est déclenché qu'à la confirmation de réception avec pesée, ou à l'expiration du délai. | C'est ce qui permet de retenir le paiement jusqu'à la réception. Les fonds restent chez Stripe (établissement de paiement), jamais sur un compte de La Bonne Chute. Le schéma est à valider avec Stripe : voir LIMITES. |
| P2 | Frais acheteur (6 %) et commission vendeur (6 % en Essentiel, 0 % pour les abonnés) calculés sur le prix du lot. La livraison est refacturée au prix transporteur, sans marge. | Conforme au cahier des charges. Tous les taux sont dans `settings` et `plans`. |
| P3 | Montants des factures **TTC**, avec la TVA ventilée selon le paramètre `vat_rate` (20 %). | Les frais affichés aux PME sont des montants finaux. À valider par un expert-comptable. |
| P4 | Frais de mise en service de la formule Connecté : ligne ponctuelle dans le même Checkout que l'abonnement. | Un seul paiement pour le client. |
| P5 | « Premier mois offert » : période d'essai Stripe de 30 jours, pilotée par le paramètre `first_month_free`. | Paramétrable. |
| P6 | Un lot ne peut avoir qu'**une transaction active**, imposé par un index unique partiel. `markPaid` est idempotent (il renvoie `alreadyPaid`). | Rend impossible le double paiement, et un webhook Stripe rejoué est sans effet. |
| P7 | Pesée réelle différente de l'estimation : le certificat de cession est régénéré avec le poids réel. Le prix n'est **pas** ajusté automatiquement ; un écart se traite par un litige, avec remboursement partiel par l'administrateur. | Évite de modifier un paiement déjà autorisé. Choix à confirmer avec les premiers utilisateurs. |
| P8 | Sans Stripe : un paiement simulé suit exactement les mêmes étapes (documents, notifications, libération des fonds). | La démo et les tests e2e couvrent toute la chaîne. |

## Produit

| # | Décision | Raison |
|---|---|---|
| M1 | Rayon de mise en relation de 50 km (`match_radius_km`). Score des acheteurs = proximité + correspondance de matière + historique. | Cahier des charges ; paramétrable. |
| M2 | Coordonnées des lots **arrondies (environ 1 km)** dans le catalogue et la carte. L'adresse exacte n'apparaît qu'après paiement. | Protège les vendeurs et évite le contournement de la plateforme. |
| M3 | Coordonnées (téléphone, e-mail) masquées dans la messagerie avant paiement (`maskContacts`). | Anti-contournement. |
| M4 | Prix suggéré = coefficient × prix du neuf (0,5 par défaut). Alerte si le prix est inférieur au prix recycleur ou supérieur à 60 % du neuf. Tous les seuils sont paramétrables. | Cahier des charges. Valeurs « À VALIDER ». |
| M5 | Reconnaissance photo : Claude (`claude-opus-5-5`) en sortie structurée validée par Zod. Sous le seuil de confiance (0,6), ou en cas de refus ou d'erreur, l'application passe en saisie guidée. Aucun repli automatique vers un autre modèle n'est configuré. | Fiabilité. L'utilisateur confirme toujours la proposition. |
| M6 | Qualification juridique par lot : `déchet`, `sous-produit` ou `à confirmer`. Elle choisit le modèle de certificat de cession. | La qualification dépend du cas et doit être confirmée par un juriste. |
| M7 | Trackdéchets est **facultatif** (déchets non dangereux). Modes : `disabled` (défaut), `simulation` et `api` (réservé, non implémenté). Le bordereau n'est jamais présenté comme obligatoire. | Cahier des charges. |
| M8 | CO2 évité affiché **seulement** si un facteur d'émission sourcé est renseigné. Les facteurs sont vides dans le seed, d'où l'affichage « CO2 non calculé ». | Interdiction d'inventer des chiffres. |
| M9 | Le QR code d'atelier ouvre la déclaration pré-authentifiée par un lien à usage unique (`qr_token` de l'organisation, régénérable). | Un opérateur sur le terrain déclare sans mot de passe. |
| M10 | Import Excel/CSV : correspondance des colonnes devinée puis corrigée par l'utilisateur. Modes « ajouter » ou « mettre à jour par référence interne ». | Formule Volume. |
| M11 | API v1 par clé (`lbc_live_…`, stockée hachée), réservée à la formule Connecté. Webhooks sortants signés `X-LBC-Signature`. | Formule Connecté. Le choix d'ERP prioritaire reste ouvert (voir ROADMAP). |
| M12 | Interface en français, code en anglais. Montants en centimes, poids en kg. | Cahier des charges. |
| M13 | Seed : 27 entreprises **fictives** suffixées « (démo) », SIRET fictifs commençant par `00000`, villes alsaciennes réelles. | Pas de vraie raison sociale ni de donnée personnelle. |

## Complément n°2 (décembre 2026)

### C0 — Commission inchangée après passage Essentiel → Volume : analyse de cause
- **Reproduction.** Un test (`tests/integration/subscription-fees.test.ts`) a été écrit d'abord.
  - En **paiement simulé**, pour une organisation neuve, le calcul serveur était déjà correct : la commission passait à 0 %. Vérifié aussi dans l'interface : fiche lot de 502 € nets (6 %) à 534 € nets (0 %).
- **Causes réelles trouvées dans le code :**
  1. **(a/f) Mode Stripe :**
     - le webhook `customer.subscription.updated` ne mettait à jour que le *statut*, jamais la *formule* : une montée faite via Stripe (portail, changement de prix) laissait `organizations.plan` à l'ancienne valeur, donc la commission restait à 6 % ;
     - `invoice.paid` et `invoice.payment_failed` n'étaient pas traités ;
     - les webhooks n'étaient pas idempotents.
  2. **(b) Changement de formule avec un abonnement existant :** il créait une *nouvelle* session Checkout, donc un second abonnement, au lieu de modifier l'abonnement en cours.
  3. **(e) Calcul dupliqué :** quatre implémentations (`effectivePlan` + `getFeeRates`) dans la fiche lot, la suggestion de prix, la création de transaction et le seed. Le seed testait `status === 'active'` sans tenir compte de l'essai.
  4. **(c) Essai simulé :** il n'expirait jamais.
  5. **Perception :** le **frais de service acheteur (6 %)** reste dû quelle que soit la formule. Il était libellé « Frais de service » sans préciser qui le paie, ce qui peut se lire comme un bug.
- **Correction à la racine :**
  - `getEntitlements(org)` (`src/server/entitlements.ts`, logique pure dans `src/lib/entitlements.ts`) et `computeFees(montant, droits)` sont désormais les seuls points de calcul. Les taux viennent de `plans` et `settings`.
  - Les lots ne stockent aucun frais dérivé. Le net vendeur est recalculé à l'affichage.
  - La transaction fige `commission_rate_bps`, `buyer_fee_bps`, `plan_at_purchase` et `entitlements_snapshot`.
  - Libellés distincts : « Commission vendeur » et « Frais de service acheteur ».
- **Frais de paiement (~1 %) :** suivi interne seulement (`payment_fee_cents`). Il n'est jamais montré au vendeur ; il est visible dans l'admin.

### C2 — Choix d'implémentation
- **Descente Volume ← Connecté avec Stripe :** la date d'effet est stockée en base (`pending_plan`, `pending_plan_effective_at`). Le cron applique ensuite le changement de prix Stripe sans prorata. Pas de *Subscription Schedules* : c'est plus simple et testable sans Stripe. Une descente vers Essentiel utilise `cancel_at_period_end`.
- **Droits calculés à la volée** avec la date courante : une échéance (descente, fin d'essai, fin de grâce) s'applique même si le cron n'est pas encore passé. Le cron ne fait que matérialiser l'échéance et envoyer les e-mails.
- **Temps réel sans Supabase Realtime** (base Neon ou PGlite) : la version `organizations.entitlements_version` est incrémentée à chaque changement. Les onglets du même navigateur sont prévenus par `BroadcastChannel`. Les autres sessions vérifient au retour au premier plan et toutes les 30 s, puis lancent `router.refresh()`.
- **Mode d'ajout mémorisé :** `users.last_entry_mode`. `/app/vendre/import` redirige vers l'onglet Excel de « Déclarer ».
- **Secret de webhook sortant :** il n'est plus affiché en permanence. Il est montré une seule fois à la création, comme les clés API.

### I2 — Durcissement : choix
- **CSP :**
  - un nonce par requête, posé par `src/proxy.ts` ; `script-src 'self' 'nonce-…' 'strict-dynamic'`, sans `unsafe-inline` ;
  - `style-src` garde `'unsafe-inline'` : une cinquantaine d'attributs `style` (largeurs de jauges, graphiques) ne peuvent pas porter de nonce ;
  - toutes les pages sont déjà rendues dynamiquement, donc le nonce n'a pas de coût supplémentaire.
- **TOTP administrateur :** obligatoire, sauf en `DEMO_MODE=true`, pour ne pas bloquer `admin@demo` pendant la phase de démonstration (consigne : ne rien changer aux comptes de démo). Un bandeau le rappelle et la checklist de mise en production l'exige.
- **Mot de passe de démo :** `demo1234` (8 caractères) reste accepté à la connexion. La règle des 12 caractères et le contrôle HIBP s'appliquent aux nouveaux mots de passe (inscription, changement).
- **Réauthentification** (10 min) sur :
  - le changement ou l'annulation de formule ;
  - la création ou révocation de clé API ;
  - l'export RGPD ;
  - l'activation ou la désactivation du TOTP ;
  - les actions admin destructrices : suspendre ou rejeter une organisation, libérer un paiement, arbitrer un litige, forcer une formule.

  Une connexion vaut réauthentification.
- **Page « Sécurité du compte » :** `/compte/securite`, hors de `/app`, pour qu'un administrateur sans organisation n'entre pas dans une boucle de redirection.
- **Temps réel :** pas de Supabase Realtime (base Neon). Voir C3 pour le mécanisme retenu.

## D — Logo officiel partout (complément n°2)
- Source unique : `public/brand` (fichiers fournis). Tous les dérivés (icônes PWA 192/512/maskable, apple-touch, favicon, image Open Graph/Twitter 1200×630, bannière e-mail 480 px, logo PDF embarqué en base64) sont produits par `scripts/brand-assets.mjs` avec sharp — redimensionnement « contain », jamais d'étirement.
- Variante blanche : `logo_la_bonne_chute_white.svg` est le même tracé que le logo noir, seul `fill` passe de #000 à #fff (pas de recoloration arbitraire : c'est l'inversion attendue pour fond sombre). Les icônes réutilisent ce tracé blanc sur fond noir, ce qui reproduit la tuile officielle sans liseré d'anticrénelage.
- Choix de variante en CSS (`.brand-light` / `.brand-dark` selon `data-theme`, y compris « system » via `prefers-color-scheme`) : aucun scintillement, aucun JS.
- E-mails : image hébergée (`/brand/email-banner.png`, URL absolue) — les clients mail bloquent souvent les SVG et les data-URI. PDF : PNG embarqué, pas d'appel réseau.
- `/design/marque` : page interne non indexée qui rappelle les règles (zone de protection, taille minimale, interdits).
