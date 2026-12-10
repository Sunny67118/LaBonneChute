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

## F + A — Photos multiples et chaîne d'images (complément n°2)
- **Téléversement photo par photo** (`POST /api/photos`) plutôt qu'un envoi groupé : barre de progression par photo, reprise d'une photo en échec sans tout renvoyer, et chaque requête reste sous les limites de corps de requête de Vercel. Une photo est d'abord « en attente » (`lot_id` nul, rattachée à l'organisation), puis rattachée au lot à la publication, dans la même transaction que la création du lot. Les photos jamais rattachées sont purgées après 7 jours (cron).
- **Règle 1 à 8** appliquée à trois niveaux : interface (bouton Analyser désactivé, 9e photo refusée), action serveur, et `createLot` / `publishLot` (donc API et Excel). Un lot en ligne ne peut pas perdre sa dernière photo. Exception assumée : une ligne Excel sans photo n'est pas rejetée mais importée en brouillon (ne pas perdre le travail de l'utilisateur).
- **Chaîne serveur (sharp)** : signature binaire → HEIC converti → orientation EXIF appliquée **avant** le ré-encodage (qui supprime EXIF/GPS/XMP) → variantes 400/800/1600 en WebP et AVIF + vignette floue 16 px en data URI + SHA-256 de la variante 1600 (clé du cache d'analyse IA). Limite de 50 Mpx contre les bombes de décompression. La photo d'origine n'est **pas** conservée (minimisation : elle contient souvent la position GPS de l'usine).
- **Compression côté navigateur** (canvas, 2560 px, JPEG 85 %) au-delà de 1,5 Mo : envoi rapide en 4G d'atelier ; le ré-encodage serveur reste la seule garantie.
- **Rotation** : nouvelles clés de stockage à chaque rotation, pour qu'aucune URL en cache ne montre l'ancienne orientation.
- **URL signées arrondies à l'heure** : même URL pendant une heure → cache navigateur efficace (`private, immutable`), sans rendre les fichiers publics.
- **Photos de démonstration** : illustrations procédurales (voir LIMITES §4), stockées une seule fois et partagées entre les lots du jeu d'essai ; la suppression vérifie qu'aucun autre lot ne référence le fichier. Cache disque des images traitées (dossier temporaire) pour garder les tests rapides.

## H — Analyse des photos par Gemini (complément n°2)
- **Choix du modèle vérifié, pas supposé** : liste des modèles obtenue par l'API officielle `ListModels` avec la clé du projet, puis appel réel `generateContent` avec sortie JSON contrainte. `gemini-3.5-flash` répond (≈ 3 à 10 s) ; `gemini-3.8-flash` renvoyait 503 « high demand ». Défaut `gemini-3.5-flash`, repli `gemini-flash-latest`, les deux configurables.
- **REST plutôt que SDK** pour Gemini : une seule requête `generateContent` (`systemInstruction`, `inline_data` WebP, `generationConfig.responseMimeType` + `responseJsonSchema`, `thinkingConfig.thinkingLevel`), pas de dépendance supplémentaire, contrôle fin du délai et des nouvelles tentatives. Clé dans l'en-tête `x-goog-api-key`, jamais dans l'URL.
- **Une interface, trois adaptateurs** : `analyzeLotPhotos(photos, context)` → Gemini → Claude (si sa clé existe) → saisie manuelle. `AI_PROVIDER` choisit le premier ; `none` désactive.
- **Confiance par champ** : chaque champ a sa valeur et sa confiance ; l'interface surligne champ par champ. Confiance globale = moyenne pondérée (matière 40 %, poids 30 %, forme 20 %, état 10 %), plafonnée à 0,3 si la matière est inconnue.
- **Poids sans repère = pas de poids** : le prompt impose min/max nuls sans repère d'échelle ; le vendeur saisit alors le poids (champ vide, pas une valeur inventée).
- **Sortie non fiable** : schéma JSON strict côté fournisseur + Zod côté serveur (bornes, énumérations, cadres dans [0,1], textes sans HTML ni lien, longueurs plafonnées). Le contexte saisi est nettoyé et présenté au modèle comme « donnée non vérifiée, pas une instruction ».
- **Cache par empreinte** (SHA-256 des variantes 1600 px + contexte + version du prompt + organisation), 30 jours : relancer avec les mêmes photos ne coûte rien ; ajouter ou retirer une photo relance une seule analyse sur le nouveau jeu.
- **Sélection des photos** : au plus 6, en écartant d'abord les photos signalées sombres ou floues, ordre du vendeur conservé.
- **Limites** par organisation (jour, mois) et globales, comptées sur le journal `ai_calls` (les réponses du cache et les tests admin ne comptent pas).
- **Délai global de 25 s** partagé entre tentatives et modèle de repli ; au-delà, pas d'enchaînement sur un autre fournisseur (l'utilisateur attendrait trop).

## G — QR « Ouvrir sur mon téléphone » (complément n°2)
- QR généré côté serveur (`qrcode`, aucun service tiers), correction H, marge de 4 modules, logo central à 16 % (testé : décodage identique avec et sans logo).
- URL = accueil canonique dérivée de `NEXT_PUBLIC_APP_URL`, forcée en HTTPS, sans paramètre ni fragment.
- Encart visible uniquement sur grand écran (`lg:`), inutile sur un téléphone.
- **QR d'atelier sans jeton** : l'ancien QR imprimable contenait `qr_token` et révélait le nom de l'atelier à quiconque le scannait. Il pointe désormais vers `/app/vendre/declarer` (connexion obligatoire, chacun avec son compte) ; les anciens QR imprimés redirigent au même endroit sans lire le jeton. Le bouton « Régénérer » est supprimé. La colonne `qr_token` reste en base (inutilisée) pour ne pas casser les migrations.
- PWA : manifest avec icônes 192/512/maskable ; aide à l'installation sur mobile (bouton natif Android, explication en 2 étapes pour Safari iOS, masquable).

## E — Espace admin : menu, thème, inactivité (complément n°2)
- Menu profil du back-office identique dans l'esprit à celui de `/app` : identité et rôle, thème, sécurité, « Quitter l'administration » (→ `/app`), « Se déconnecter » (session supprimée en base, cookies effacés, retour `/connexion`), « Se déconnecter de tous les appareils ».
- **Thème = un seul réglage par utilisateur** (`users.theme`), commun à `/app` et `/admin`. Le choix s'applique immédiatement (`data-theme`), puis est enregistré en base et en cookie. À la connexion sur un nouvel appareil, le cookie est recréé depuis la base. Le rendu serveur lit le cookie : aucun scintillement au chargement ; « Système » suit `prefers-color-scheme` en CSS.
- **Inactivité admin (30 min)** : appliquée par le serveur (`sessions.last_seen_at`) ; l'interface prévient 5 min avant avec un compte à rebours, « Rester connecté » prolonge la session (`/api/me/ping`), sinon déconnexion. L'activité dans la page (clic, clavier, défilement) prolonge aussi la session, au plus une fois par minute.
- Formulaire « Changer la formule » dans `/admin/organisations` (motif obligatoire, essai facultatif, réauthentification) ; frais de paiement affichés à part dans `/admin/transactions`.
- **Proposition non implémentée** : une couleur d'accent personnalisable par organisation (variable `--accent` + contrôle automatique du contraste AA). Écartée pour l'instant : elle entrerait en conflit avec la charte (logo noir et blanc, vert/orange des modes Acheter/Vendre) et multiplierait les cas de contraste à tester.

## B — Profils cliquables et réactions emoji (complément n°2)
- **Profil public = liste blanche explicite** (`src/server/profiles.ts`) : nom, initiales, badge vérifié, ville et région, date d'inscription, note et avis (auteur affiché « Entreprise de {ville} »), transactions réalisées, matières vendues/recherchées, tonnes réemployées et CO₂, délai moyen de réponse, lots en ligne. Jamais d'adresse, d'e-mail, de téléphone, de SIRET ni de coordonnées GPS : un test vérifie que ces valeurs n'apparaissent pas dans la réponse.
- **Le nom de l'organisation devient public.** La fiche lot indiquait « Raison sociale communiquée après paiement », mais la messagerie affichait déjà ce nom avant paiement, et le cahier des charges demande le nom dans le profil public. Le texte de la fiche est corrigé : seuls l'adresse exacte, le SIRET et les coordonnées restent réservés à l'après-paiement.
- Tiroir (`role="dialog"`, `aria-modal`) : focus placé sur « Fermer », piège de Tab, Échap ferme et rend le focus au nom cliqué ; page complète sur `/organisations/[id]`. API `/api/organisations/[id]` limitée à 120 requêtes/min par IP.
- Noms cliquables : messagerie (expéditeur), fiche lot (« Le vendeur »), transaction (contrepartie, acheteur ou vendeur). **Pas sur les cartes du catalogue** : la carte entière est déjà un lien, et un bouton imbriqué dans un lien n'est pas accessible ; le profil s'ouvre depuis la fiche.
- **Réactions** : table `message_reactions`, clé primaire (message, utilisateur, emoji) = unicité ; liste blanche fermée de 56 emoji (`src/lib/reactions.ts`), vérifiée côté serveur avant toute écriture ; la base borne aussi la longueur. Seuls les participants du fil (vendeur du lot ou acheteur du fil) lisent et écrivent. Comme pour les autres tables, la RLS est active sans politique pour les rôles exposés au navigateur : l'accès passe par le serveur, qui fait le contrôle.
- **« Temps réel » par interrogation toutes les 5 s** (seulement onglet visible) plus BroadcastChannel entre onglets, au lieu de Supabase Realtime : l'application n'expose pas de client Supabase au navigateur et la base de production est Neon. Mise à jour optimiste au clic, corrigée par la réponse du serveur.
- Barre rapide au survol/focus (bouton « Réagir au message », donc aussi au clavier) ou appui long sur mobile ; « + » ouvre le sélecteur complet ; Échap ferme. Petit rebond désactivé si `prefers-reduced-motion`.
- **Notification de réaction non implémentée** (marquée optionnelle) : elle ajouterait du bruit aux notifications existantes ; à ajouter avec un réglage dédié si les utilisateurs la demandent.

## Thème clair par défaut (9 décembre 2026)
- À la demande du propriétaire, le site s'ouvre en **clair** (visiteurs, nouveaux comptes, `/app` et `/admin`). Les comptes existants, qui n'avaient que l'ancienne valeur par défaut « sombre », passent en clair (migration `0012`). Chacun peut toujours choisir « Sombre » ou « Système » dans son menu profil, et ce choix reste mémorisé sur le compte.

## Données de démonstration enrichies (10 décembre 2026)
- `src/server/seed-extra.ts` ajoute environ 50 entreprises fictives (Alsace), environ 140 lots en ligne (toutes matières), 90 ventes passées sur 12 mois avec avis, des conversations (dont des questions sur les lots du vendeur démo) et des favoris. Comptes `client1@demo` à `client52@demo`, mot de passe `demo1234`.
- **Complément versionné, sans effacement** : appliqué une seule fois (repère `demo_seed_extra` dans `settings`), dans une transaction (tout ou rien), seulement si `DEMO_MODE=true`. Il s'ajoute aux bases existantes, y compris en production, au démarrage suivant ; `npm run db:seed` l'applique aussi.
- Les alertes « nouveau lot » déclenchées par ces créations sont nettoyées (on garde les 8 plus récentes) et les e-mails correspondants ne sont pas conservés.
- Fonctions Vercel en région `fra1` (Francfort), la même que la base Neon : auparavant `iad1` (États-Unis), soit un aller-retour transatlantique par requête SQL.

## Recherche intelligente du catalogue (10 décembre 2026)
- **Modèle Hugging Face exécuté sur notre serveur** : `Xenova/multilingual-e5-small` (version ONNX de `intfloat/multilingual-e5-small`, licence MIT, 384 dimensions, int8 ≈ 118 Mo), via Transformers.js et ONNX Runtime. Les requêtes de recherche ne sont envoyées à aucun tiers ; Hugging Face sert seulement à télécharger les poids, une fois par instance (cache `/tmp` sur Vercel, `.data/models` en local).
- Gemini reste utilisé pour l'analyse des photos ; les deux sont indépendants.
- **Recherche hybride** : cosinus du modèle + score de mots-clés pondéré par la rareté (IDF), sur un texte enrichi (annonce + lexique d'usages et de synonymes : PMMA → plexiglas, vitrine ; laiton → plomberie, raccords ; tube acier → châssis, remorque…). Le modèle seul trouvait 3 requêtes d'usage sur 7 ; avec le lexique 5 sur 7 ; avec le score hybride, la batterie de 14 requêtes de test donne de bons premiers résultats.
- **Coupure relative** : on garde les lots proches du meilleur résultat ; une requête sans lien avec le catalogue (« mousse ») ne renvoie rien plutôt que des lots hors sujet.
- **Vecteurs dans une table séparée** (`lot_search_index`) avec l'empreinte du texte indexé : recalcul seulement si l'annonce change ; les `select l.*` ne transportent pas les vecteurs. Classement en mémoire (tableau de réels), identique en local et en production ; au-delà de quelques milliers de lots : pgvector + index HNSW (Neon le propose).
- **Jamais bloquant** : si le modèle n'est pas prêt en 2,5 s (démarrage à froid), la page répond par mots-clés et le chargement continue ; le catalogue précharge le modèle dès son ouverture ; le cron indexe les lots publiés. `SEMANTIC_SEARCH=off` désactive la fonction.
- **Sur Vercel, le modèle tourne dans une fonction dédiée** (`/api/search/embed`, seule à embarquer le moteur ONNX Linux x64, ≈ 111 Mo). L'embarquer dans toutes les pages empêchait Vercel de les regrouper : refus du déploiement (plus de 12 fonctions sur l'offre Hobby). Les pages appellent cette fonction avec un jeton interne (HMAC dérivé d'`APP_SECRET`), délai de 4 s pour une requête puis repli sur les mots-clés. En local, le modèle tourne dans le même processus (`SEARCH_EMBEDDER=local|remote` pour forcer).
- L'ouverture du catalogue réveille la fonction du modèle (au plus une fois toutes les 5 min par instance), qui en profite pour indexer les lots publiés ; une recherche n'indexe elle-même que 48 lots manquants au plus, pour ne jamais faire attendre. Mesuré en production : environ 0,5 s par recherche à chaud.

## Fiche technique matière — chantier K (10 décembre 2026, branche `feat/fiche-matiere-et-flux`)
**Audit de départ.** Un lot ne portait que matière, forme, nuance libre, état, dimensions en texte : impossible de filtrer sur une épaisseur ou de comparer deux lots. Trois portes d'entrée (formulaire photo, import Excel, API v1) appelaient déjà toutes `createLot` : c'est là que les règles de la fiche sont appliquées, une seule fois.
- **Moteur piloté par des définitions** (`spec_field_definitions`, migration `0014`) : formulaire, fiche lot, filtres, comparateur, modèle Excel et schémas OpenAPI sont générés depuis les mêmes lignes. Ajouter un champ = ajouter une ligne (page admin « Référentiels matières »). Validation Zod générée dynamiquement (`src/lib/specs.ts`, partagée client/serveur).
- **Stockage** : `lots.specs` (jsonb, GIN) + colonnes indexées dérivées par trigger (`spec_designation`, épaisseur/largeur/longueur min-max, humidité, polymère, certifié) pour les filtres rapides. Plages stockées `{min,max}` en unité SI ; conversion à la saisie.
- **Provenance par valeur sensible** (certificat, analyse, marquage, déclaré, normatif, IA, inconnu). « Certificat » n'est accepté que si un document **confirmé** déclare justifier ce champ ; sinon il redescend à « déclaré ». L'IA reste « à confirmer ».
- **Complétude** = poids du niveau (obligatoire 3, recommandé 2, facultatif 1) × qualité de la provenance. Étiquettes : base / complète (obligatoires remplis et ≥ 70 %) / certifiée (certificat confirmé). La famille « autre » reste « base » (pas de référentiel).
- **Valeurs normatives** : seules S235JR, 1.4307, 1.4404 et 6060 ont une composition, recoupée sur plusieurs fiches producteurs (sources citées dans la ligne). Toutes les lignes sont « À VALIDER ». Les autres nuances n'ont que leur désignation : on préfère un vide à un chiffre de mémoire.
- **Garde-fou déchets dangereux** : questions administrables ; une réponse « oui » bloque toujours (même en brouillon) ; la déclaration de non-dangerosité est exigée à chaque publication et **redemandée** à chaque remise en ligne.
- **Où la fiche est exigée** : publication depuis le formulaire, l'API et l'import. Les lots internes `manuel` et le jeu de démonstration ne sont pas bloqués (leur fiche est complétée par `seed-specs.ts`).
- **Import Excel / API : une ligne incomplète devient un brouillon « à compléter »** (avertissement ligne par ligne), comme une ligne sans photo, au lieu d'un refus : un export ERP existant ne doit pas échouer en bloc. Les valeurs **invalides** restent des erreurs. L'API, appelée ligne par ligne, refuse avec `invalid_specs` et le détail par champ, sauf `publish: false`.
- **Modèle Excel par famille** : feuilles « Lots », « Aide » (niveau, unité, format) et « Listes » (valeurs autorisées, nuances de référence). SheetJS (édition communautaire) n'écrit pas de validation de données : les listes déroulantes sont remplacées par cette feuille. Colonnes `<clé>_min/_max` pour les plages, `composition_<El>_min/_max`.
- **Fiche figée à la commande** (`transactions.spec_snapshot`) : pièce de référence d'un litige « non-conformité » (champs contestés cochés, comparés aux valeurs figées dans le back-office).
- **Modification après publication** : nouvelle version (`lot_spec_versions`) ; si elle touche un champ sensible, obligatoire ou une dimension, les acheteurs qui suivent le lot (favori, alerte) sont prévenus.
- **Cahier des charges acheteur** (`buyer_requirements`) : nuances acceptées, plages, valeurs exigées/exclues, certificat, complétude minimale. Verdict par lot : conforme / à vérifier (valeur absente ou plage en partie hors critère) / non conforme. Calcul applicatif (≤ 500 lots par matière) plutôt qu'en SQL : la règle reste unique et testée.
- **Tri du catalogue** : la complétude remonte légèrement un lot (−1 km par tranche de 10 % ; ou +1 h de fraîcheur par point), sans écraser la distance.
- **Prix par nuance (K9)** : non implémenté. Le prix de référence reste par matière/forme ; une nuance certifiée n'a pas de référentiel de prix sourcé. À reconsidérer quand des ventes par nuance existeront.
- **Documents** : PDF (signature et contenu actif refusés) ou image ré-encodée sans métadonnées ; 4 Mo max (limite des server actions), 10 par lot. Un acheteur ne voit que les documents **confirmés** par le vendeur, par lien signé de 10 min. Lecture automatique (IA) des certificats en image seulement, proposition à confirmer champ par champ.
- **Référentiels administrables** : édition, import CSV (tout ou rien, erreurs par ligne), export réimportable, journal avant/après dans `audit_log` (`specref.*`). Un champ n'est jamais supprimé, seulement désactivé (des fiches y font référence).

## Remettre en vente — chantier M (10 décembre 2026)
- **Toujours un brouillon** : « Remettre en vente », « Dupliquer », la sélection multiple, le rappel hebdomadaire et la programmation créent un brouillon ou une notification. **Rien n'est publié sans confirmation humaine.** Seule exception : l'API `republish`, où l'ERP fournit explicitement chaque confirmation (quantité, photos, documents, déclaration, engagement de disponibilité).
- **Règles de copie dans un module pur** (`src/lib/republish.ts`), testées unitairement. Sont repris la fiche, la description, le conditionnement et l'adresse. Sont vidés les numéros de lot et de coulée et la date de mesure d'humidité. La provenance « certificat » redescend à « déclaré ». Ne sont jamais copiés le poids réel, les transactions, les messages, les avis, les snapshots, les documents générés et la déclaration de non-dangerosité.
- **Liste « À confirmer »** stockée dans `lots.republish_checks`. Quantité et prix exigent un clic explicite, même si la valeur ne change pas. Photos et documents sont recalculés depuis la base (au moins une photo confirmée ; aucun document repris non confirmé). `publishLot` refuse tant qu'un point manque, quelle que soit la porte d'entrée.
- **Photos et documents partagés par référence** : une nouvelle ligne pointe vers le même fichier. Le fichier n'est effacé que lorsqu'aucune ligne ne le référence plus, donc le lot d'origine n'est jamais cassé. Les photos reprises non confirmées sont retirées à la publication : l'acheteur ne les voit jamais.
- **Revalidation** : une valeur reprise devenue invalide (liste ou bornes modifiées dans les référentiels) n'est pas copiée. Elle est listée « à corriger » au lieu de bloquer la duplication.
- **Lignée** (`source_lot_id`) : « Série déjà vendue N fois » et rattachement au même flux, utilisé au chantier L. Une requête récursive est bornée à 50 niveaux. L'export Excel « mes lots précédents » porte une colonne `lot_origine` qui recrée ce lien à la réimportation.
- **Dépôt programmé** (`available_from`, 90 jours au plus) : publié et visible (« Dès le … »), mais `startPurchase` refuse l'achat avant la date. C'est la seule façon d'annoncer un stock futur sans laisser croire qu'il existe déjà.
- **Doublon involontaire** : si l'original est encore en ligne ou réservé, il faut cocher « lot supplémentaire ». La publication d'un lot repris demande en plus l'engagement « matière disponible à la date de mise en ligne ».
- **Prix** : trois repères (dernier prix vendu de la série, prix suggéré du jour, moyenne des ventes sur 12 mois de la matière), alerte si la référence a bougé de 10 % ou plus, net vendeur calculé avec les droits **actuels** (`getEntitlements`).
- **Droits** : la duplication simple est ouverte à toutes les formules. La sélection multiple (30 lots au plus) et l'export Excel demandent Volume ou Connecté ; l'API demande Connecté (clé API). Plafonds : 20 duplications par minute et 200 par jour par organisation.
- **Rappels** : `republish_reminders` (un jour de la semaine par lot), envoyés par le cron quotidien avec un lien vers l'assistant, au plus une fois par jour.
- **Pas de micro-animation de « dédoublement » de carte** : l'assistant est une page serveur, pas un tiroir animé. C'est un choix de simplicité ; la page reste utilisable à une main (clavier numérique pour les quantités, lien direct vers l'ajout de photo).

## Flux récurrents, radar d'approvisionnement et ML — chantier L (10 décembre 2026)
- **TypeScript plutôt que Python** : le modèle (gradient boosting quantile, ~150 lignes) et la simulation tournent dans l'application. Pas de second service à héberger, sécuriser et maintenir sur l'offre Vercel Hobby (12 fonctions), pas de dépendance native. Entraînement en 1 à 2 s, modèle d'environ 150 Ko stocké en JSON dans `model_registry`. Les scripts hors ligne sont dans `/ml` (exécutés avec `tsx`). Contrepartie : pas de LightGBM ni de scikit-learn ; l'implémentation est testée et comparée aux références dans `docs/ML-EVAL.md`.
- **Trois niveaux** : niveau 0 statistique (toujours calculé : score, catégorie, prochain dépôt), niveau 1 ML (seulement s'il bat le niveau 0 sur les 8 dernières semaines du flux, avec assez d'historique), niveau 2 couverture d'un besoin (Monte-Carlo, flux supposés indépendants). Un seul point d'entrée : `forecastOne`.
- **Regroupement en flux** : matière + désignation normalisée (nuance, alliage, essence…) + classe d'épaisseur (≤ 3, 3–10, 10–30, > 30 mm), par vendeur. Règle simple et explicable plutôt qu'un regroupement automatique opaque. Rattachement à la publication, marqué « proposé » jusqu'à confirmation du vendeur ; un lot remis en vente hérite du flux de son original (confirmé d'office) ; « nouveau flux à part » toujours possible. Rattrapage des lots publiés avant cette version par la tâche quotidienne.
- **Score de régularité public** sur 100 : intervalles 35, volumes 20, ponctualité 15, ancienneté 10, stabilité de fiche 10, conformité 10 ; seuils 75 / 55. Le flux déclaré par le vendeur sert de référence : un flux « déclaré hebdomadaire » qui dépose tous les mois est pénalisé. Valeurs a priori par famille (intervalle, quantité) « À VALIDER ».
- **Intervalles calibrés** : les intervalles bruts du ML couvraient 61 % au lieu de 80 %. Calibration hors échantillon par horizon (origines avant la période de validation, modèle entraîné encore plus tôt) : facteur d'élargissement minimal autour de la médiane, jamais décroissant avec l'horizon. Production : 16 semaines de calibration, 8 de validation.
- **Activation** : un modèle entraîné n'est activé que s'il bat le niveau 0 en perte pinball globale ; sinon il reste « candidat ». Réentraînement tous les 28 jours. Retour arrière et coupure dans `/admin/radar`, ou `FEATURE_FLOW_ML=off`.
- **Confidentialité** : la vue acheteur passe par une seule fonction (`buyerFlowView`). Elle montre catégorie, profil, fourchette de volume mensuelle par paliers (au moins 4 dépôts), fenêtre de prochain dépôt, tendance, conformité (au moins 5 ventes). Visibilité au choix du vendeur : standard, minimal, masqué. Dans la couverture, les sources à visibilité réduite ou peu documentées sont agrégées en « Autres sources ». Probabilités par pas de 5 %, quantités à 2 chiffres significatifs.
- **Part captable** : saisie par l'acheteur, sinon estimée d'après ses achats sur ses sources (rapprochée de la valeur par défaut avec 3 pseudo-observations), sinon 50 % (« À VALIDER »).
- **Scénarios « et si »** : paramètres d'URL validés par Zod, calcul à la demande (< 2 s), jamais enregistrés comme situation actuelle. Pas de JavaScript côté client.
- **Alertes** : dépôt attendu non arrivé, régularité en baisse (−15 points), nouvelle source compatible, couverture sous le seuil (70 %), dépendance (> 60 %). Dédoublonnées par clé (`supply_alert_log`, une par flux ou besoin et par semaine), réglables par besoin.
- **Démonstration** : 15 flux synthétiques sur des vendeurs fictifs (`demo = true`), deux besoins pour `acheteur@demo`, premier entraînement au seed. Date d'ancrage stockée (`demo_flows_anchor`) : la tâche quotidienne prolonge les séries sans réécrire le passé.
- **Pas de contrat-cadre** : aucune réservation ni engagement de volume ; prévisions « informatives, sans engagement du vendeur » à l'écran et dans les CGU.

## Prévisions réservées à Connecté, démo étendue et visuels publics — complément n° 5 (10 décembre 2026, branche `feat/ml-premium-visuels`)

### N1 — Droits
- **Une seule règle serveur** : `canForecast` (réglage `forecast_plans`, par défaut `connecte`) dans `getEntitlements`. Tous les points d'accès la vérifient : pages besoins / couverture / scénarios, actions, `GET /api/v1/flows?forecast=1` (403 `forecast_not_in_plan`), tâches planifiées (pas de calcul de couverture ni d'alerte de couverture hors Connecté). Masquer un bouton ne suffit pas.
- **Restent ouverts à toutes les formules** : fiche matière, remise en vente, alertes classiques, « Suivre cette source », badge de régularité simple, nombre de dépôts, historique du vendeur sur ses propres flux.
- **Montée immédiate, descente à la fin de la période** ; les besoins et sources suivies sont **conservés** et redeviennent visibles au retour à Connecté. Avertissement : « Vous perdrez l'accès aux prévisions le JJ/MM ».
- **À VALIDER** : Connecté est ouvert à toute organisation (pas seulement aux comptes avec ERP).
- **À VALIDER** : les 1 500 € de mise en service ne sont facturés qu'à l'**activation du connecteur**, pas à la souscription.

### N2 / N3 — Aperçu verrouillé et simplification
- **Aperçu verrouillé** : graphique flouté calculé sur des données de démonstration (jamais celles d'un vendeur réel) + tiroir de montée en formule en contexte.
- **Vocabulaire** : « flux » → « source régulière », « score » → « fiabilité », P10/P50/P90 → cas prudent / probable / favorable, « couverture » → « Serai-je approvisionné ? ». Glossaire administrable (`glossary_terms`, migration `0017`), bulles « ? » en popover natif (HTML valide dans un paragraphe).
- **Écrans modifiés** : liste et détail Approvisionnement (verdict feu tricolore, « Que faire maintenant ? », au plus 3 cartes et 5 blocs, vue Simple par défaut / Détaillé mémorisée dans le cookie `lbc_appro_vue`), assistant de besoin en 3 questions, visite guidée en 4 étapes (localStorage), états vides, retours avec « Annuler » (jeton `?annuler=` traité par `undoAction`), tableau de bord acheteur, Mes flux, fiche source, fiche lot. Recette : `docs/RECETTE-UX.md`.

### O — Jeu de démonstration étendu
- **Activation** : `SEED_DEMO_LARGE=true` au démarrage, `npm run seed:demo-large`, ou bouton admin « Ajouter le jeu de démo étendu » (`/admin/radar`). Idempotent (marqueur `demo_large_version`). Environ 30 s.
- **Contenu** : 30 vendeurs et 25 acheteurs « (démo) », 48 sources sur 11 profils (dont « interrompu »), environ 1 100 dépôts historiques et 690 ventes, 80 lots en ligne avec fiche complète, besoins contrastés, compte `connecte@demo` (formule Connecté, vend et achète).
- **Hypothèses** : les lots historiques sont un échantillon des dépôts (pas un lot par semaine), insérés en masse ; part captable fixée explicitement à 50 % (90 % pour le cas « dépendance ») pour que la couverture ne dépende pas de l'historique d'achat ; dates de création des sources antidatées et alerte « nouvelle source » limitée à 3 par besoin (sinon plus de 600 alertes au premier passage).
- **ML** : l'évaluation porte désormais sur 63 sources (15 de base + 48 étendues), voir `docs/ML-EVAL.md`.

### P — Visuels publics
- **Illustrations maison** en SVG (composants React thémables par variables CSS, exportés dans `public/illustrations` par `npm run illustrations:build`, < 7 Ko chacun) : aucun logo, visage, emoji ni nom de concurrent.
- **Animation d'accueil** de 10 s en CSS pur, figée si « réduire les animations » est activé.
- **Connecteur ERP** : SAP et Divalto affichés « En préparation » par défaut (`erp_connectors_status`, modifiable dans `/admin/connecteurs`). Aucune compatibilité n'est affirmée tant que le connecteur n'existe pas ; mention « marques citées à titre d'information, sans partenariat ». Formulaire « Être prévenu » (`erp_interest`, consentement RGPD obligatoire, limité par IP hachée, journal sans e-mail), migration `0018`.
- **Navigation** : « Comment ça marche » mène à `/comment-ca-marche` ; l'ancienne page FAQ reste sous « Aide » (`/aide`).

## Chuti, l'assistant IA — complément n° 6 (10 décembre 2026, branche `feat/agent-chuti`)

Le détail du fonctionnement est dans `docs/AGENT.md`.

- **Personnage** : le SVG officiel est découpé automatiquement (`chuti:build`), sans changer le tracé. Les états sont animés par des transformations de groupes, jamais en redessinant. Les icônes d'état (points, coche, point d'interrogation…) sont des superpositions extérieures au personnage.
- **Fournisseur** :
  - Gemini par défaut, appelé directement en REST (`streamGenerateContent` en SSE, appels de fonctions, `thoughtSignature` renvoyée telle quelle), sans SDK supplémentaire. Repli automatique sur `GEMINI_FALLBACK_MODEL` en cas de 404 ou 503. Claude reste possible (`AGENT_PROVIDER=claude`, SDK officiel).
  - **Réflexion `minimal` par défaut** : mesure faite avec une vraie clé, un tour prend de 1 à 3 s, contre 7 à 10 s en `low`. Avec `low`, une question avec outil dépassait parfois le délai de 25 s.
- **Mode simplifié sans modèle** : il garantit le service sans clé, en panne, au-delà du budget ou avec le coupe-circuit actif. Il reconnaît des intentions et appelle **les mêmes outils** que le modèle, donc les chiffres sont identiques. Il est aussi le **filet de sécurité** du modèle : un montant non sourcé, un secret ou une réponse vide est remplacé par la réponse déterministe.
- **Refus avant le modèle** (expressions régulières testées sur le texte et sur sa version sans accents) : refus prévisibles, testables et gratuits. Le texte sans accents est nécessaire parce que `\b` ne fonctionne pas devant une lettre accentuée en JavaScript (« aux élections »). L'évaluation a révélé ce défaut.
- **Contrôle de vérité des montants**, avec une frontière numérique : « 99 € » n'est pas validé par la présence de « 159 € ».
- **Actions** : proposition, puis carte, puis confirmation explicite. Jeton à usage unique (seule l'empreinte est stockée), empreinte des paramètres, validité de 15 minutes, réservation atomique. Hypothèse : 15 minutes suffisent pour lire et confirmer, sans laisser traîner un jeton valide.
- **Base de connaissances** : en Markdown dans le dépôt, relue comme du code. Les montants passent par des variables résolues à la volée, pour qu'un changement de grille tarifaire ne laisse jamais de réponse périmée. Recherche hybride (BM25 français et vecteurs e5 locaux déjà utilisés par le catalogue), sans pgvector ni service externe.
- **Masquage dans le navigateur, puis sur le serveur** : le navigateur n'affiche, n'envoie ni ne conserve un numéro de carte. Hypothèse : un numéro de 16 chiffres au format « 4 × 4 », ou précédé de « carte », est masqué même s'il échoue au contrôle de Luhn, car un numéro mal recopié reste une donnée bancaire.
- **Conservation** : 90 jours par défaut. Rien n'est conservé côté serveur pour les visiteurs anonymes. L'admin ne lit que les conversations signalées ou partagées, et chaque lecture est journalisée.
- **Plafonds par défaut** (« À VALIDER » selon l'usage réel) : 80 messages par jour et par utilisateur, 300 par organisation, 30 par visiteur, 10 par minute, budget de 5 $ par jour.
- **Évaluation** : 62 cas de référence (`agent:eval`) en mode simplifié en CI (seuil de 95 %), et avec le modèle à la demande. La logique pure du verdict d'approvisionnement a été extraite dans `src/lib/forecast/verdict.ts` (réexportée par le composant) pour que le script tourne hors de React.
- **Migration `0020`** : tables de l'agent, colonnes `users.agent_tips` et `lots.agent_draft`, paragraphes Chuti des CGU et de la politique de confidentialité. Ces paragraphes ne sont ajoutés que si le texte ne mentionne pas déjà Chuti.
