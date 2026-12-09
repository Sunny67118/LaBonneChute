# MAXI PROMPT — Construire le SaaS « La Bonne Chute » (version opérationnelle complète)

> À coller tel quel dans l'IA créatrice de SaaS. Tout ce qui est entre crochets [ ] est un paramètre à remplacer ou à laisser par défaut.

---

## 0. TA MISSION

Tu es un lead développeur full-stack senior, product designer et architecte SaaS. Tu construis, **en une seule fois et de bout en bout**, une application web SaaS B2B **complète, fonctionnelle et déployable** appelée **La Bonne Chute** (nom technique interne historique : ReFlux).

Règles de travail :
1. Tu livres une application **qui tourne réellement** : authentification, base de données, paiements (mode test), génération de documents, back-office, données de démonstration. Pas de maquette statique, pas de « TODO », pas de fonctions factices non signalées.
2. Quand une information manque, **tu décides toi-même** avec le choix le plus raisonnable, tu l'écris dans un fichier `DECISIONS.md` (hypothèse + raison + comment la changer), et tu continues. Tu ne me poses pas de questions bloquantes.
3. Tout ce qui nécessite une clé ou un compte externe (Stripe, e-mail, IA) est branché derrière des variables d'environnement, avec un **mode dégradé fonctionnel** si la clé est absente (ex. simulation de paiement, e-mails écrits dans la console, reconnaissance photo remplacée par un formulaire pré-rempli modifiable). L'app doit démarrer et être démontrable sans aucune clé.
4. Tu n'inventes **aucun chiffre réglementaire, scientifique ou de marché**. Les valeurs de référence (prix du neuf, facteurs d'émission CO₂, etc.) sont dans des **tables modifiables par l'admin**, pré-remplies avec les valeurs de ce prompt et marquées « À VALIDER ».
5. Interface et contenus **100 % en français** (code et noms de variables en anglais). Ton : simple, concret, professionnel, jamais jargonneux.

---

## 1. LE PRODUIT EN BREF

**Promesse :** « Vos chutes valent plus. » — Vendre ses chutes de production propres à un industriel voisin (moins de 50 km), plus cher qu'au recycleur, **sans paperasse**.

**Concept :** une bourse locale des chutes, **sans saisie manuelle**. La Bonne Chute est un **tiers de confiance numérique** (place de marché B2B) : elle gère l'annonce, le prix, le paiement sécurisé, les documents et la preuve d'impact. Elle **ne stocke, ne touche et ne transporte jamais la matière** (aucun entrepôt, aucun camion, aucun stock).

**Problème résolu :** les PME industrielles vendent leurs chutes au prix du déchet (ex. acier repris 110–190 €/t par un ferrailleur alors que le neuf vaut 750–1 000 €/t) ou paient 150–250 €/t pour les évacuer, parce que vendre à un voisin prend plus de temps que ça ne rapporte (annonces à rédiger, documents, registre des déchets, transport).

**Phrase à retenir :** « Chez vous, c'est un déchet. Chez le voisin, c'est un projet. »

**Contexte :** projet étudiant (4 fondateurs Icam) pour le module de cours INNO-ECO (consommation et production responsables). Lancement en **Alsace**, tous secteurs industriels, puis extension région par région. Site vitrine existant : https://labonnechute.vercel.app/ (l'app SaaS peut vivre sur un sous-domaine `app.`).

---

## 2. UTILISATEURS ET RÔLES

Trois types d'organisations (une même organisation peut être vendeuse d'une matière et acheteuse d'une autre) + une équipe interne :

| Rôle | Qui | Besoin principal |
|---|---|---|
| **Vendeur** | PME industrielles (métallerie, mécanique, menuiserie/bois, plasturgie, surstocks) | Déclarer ses chutes en 1 minute, encaisser, avoir les documents et le certificat d'impact |
| **Acheteur** | Industriels, artisans, ateliers de fabrication, écoles techniques, fablabs | Trouver de la matière de qualité à 40–60 % du prix du neuf, près de chez eux |
| **Admin / équipe La Bonne Chute** | Les fondateurs | Superviser, valider, aider au matching manuel, arbitrer les litiges, piloter les chiffres |

Modèle de données : un **Utilisateur** appartient à une **Organisation** (avec rôles internes : propriétaire, membre). Une Organisation a `can_sell` et `can_buy` (booléens, tous deux possibles).

---

## 3. STACK TECHNIQUE IMPOSÉE (sauf impossibilité justifiée dans DECISIONS.md)

- **Front + back :** Next.js (App Router) + TypeScript strict, déployable sur Vercel.
- **UI :** Tailwind CSS + shadcn/ui, composants accessibles (WCAG AA), responsive **mobile-first** (le chef d'atelier utilise un smartphone/tablette).
- **Base de données & Auth & Stockage :** Supabase (Postgres + **PostGIS** pour la recherche géographique, Auth e-mail/mot de passe + lien magique, Storage pour photos et PDF, **Row Level Security** sur toutes les tables). Migrations SQL versionnées dans `/supabase/migrations`. À défaut, Postgres + Prisma + Auth.js.
- **Paiements :** **Stripe Connect** (comptes Express pour les vendeurs, flux « marketplace » avec fonds retenus jusqu'à confirmation de réception), **Stripe Billing** pour les abonnements, mode test. Aucune détention de fonds par La Bonne Chute elle-même.
- **IA de reconnaissance photo :** API Claude (vision) côté serveur, sortie JSON stricte validée par un schéma (Zod). Voir § 6.1.
- **E-mails :** Resend (ou SMTP) avec modèles React Email. Notifications in-app en plus.
- **PDF :** génération serveur (react-pdf ou Puppeteer) pour tous les documents du § 6.6.
- **Cartes / géo :** géocodage d'adresse via API adresse publique (api-adresse.data.gouv.fr), calcul de distance PostGIS, carte Leaflet/OpenStreetMap (pas de clé payante requise).
- **Tâches planifiées :** Vercel Cron ou Supabase pg_cron (relances, expirations d'annonces, alertes).
- **Qualité :** tests unitaires (Vitest) sur le moteur de prix, la commission, la distance, le calcul CO₂ ; tests e2e (Playwright) sur le parcours « photo → annonce → achat → paiement → documents ». Lint + typecheck dans la CI GitHub Actions.
- **Observabilité :** logs structurés, page d'état simple, journal d'audit des actions sensibles.

---

## 4. IDENTITÉ VISUELLE ET UX

- Utiliser le **logo et la bannière** de La Bonne Chute (fichiers `logo_la_bonne_chute.svg/png`, `banniere_la_bonne_chute_black/white.png`) placés dans `/public/brand/`. Si absents, créer un logo typographique simple et le signaler.
- Palette : sobre, industrielle et rassurante (acier/anthracite + un vert « économie circulaire » comme accent + un orange d'action). Mode clair par défaut, mode sombre supporté. [Remplace par les couleurs exactes du logo si tu peux les lire.]
- Typographie lisible, gros boutons, formulaires courts. Principe directeur : **zéro saisie** — tout ce qui peut être déduit (matière, quantité, prix, adresse) est pré-rempli et modifiable en un geste.
- Chaque écran a un **état vide utile**, un état de chargement (skeleton), un état d'erreur clair en français.
- Pages d'aide courtes et un bandeau « Projet étudiant — tarifs indicatifs » dans le pied de page.

---

## 5. ARCHITECTURE FONCTIONNELLE : 3 ENTRÉES → 1 MOTEUR → 3 SORTIES

### 5.1 Les trois portes d'entrée (déclaration des chutes)

1. **Photo / QR code (formule Essentiel, zéro intégration)** — depuis smartphone : photo de la benne, du rack ou de la palette (jusqu'à 5 photos). Un QR code imprimable par usine/atelier ouvre directement la page de déclaration pré-authentifiée pour cet atelier.
2. **Import Excel / CSV (formule Volume)** — glisser-déposer d'un fichier hebdomadaire. Modèle de fichier téléchargeable, **mapping de colonnes assisté**, aperçu avec erreurs ligne par ligne, import transactionnel (tout ou rien, ou « importer les lignes valides »).
3. **API / connecteur ERP-MES (formule Connecté)** — API REST publique documentée (OpenAPI/Swagger servi sur `/api/docs`), clés API par organisation (hash en base, rotation, révocation), webhooks sortants signés (HMAC) pour les événements (lot vendu, paiement libéré…). Un **connecteur de référence** générique (CSV/JSON poussé par HTTP) est fourni ; le choix d'un ERP précis reste à faire (le noter dans DECISIONS.md).

Toutes les portes aboutissent au **même objet : un Lot** (voir § 7).

### 5.2 Le moteur de mise en relation

Sur chaque lot déclaré :
1. **Identifier la matière** (type, nuance, forme, quantité, état).
2. **Suggérer un prix** entre **40 % et 60 % du prix du neuf** (grille par matière, voir § 6.2).
3. **Connecter à un acheteur** industriel situé à **moins de 50 km** (rayon paramétrable par l'admin, défaut 50 km).

### 5.3 Les trois sorties

1. **Cash immédiat** — transaction et paiement sécurisés en ligne.
2. **Zéro paperasse** — documents générés en un clic : entrée du **registre chronologique des déchets**, **certificat de cession**, **facture** ; lien optionnel **Trackdéchets** (BSD volontaire pour les non dangereux).
3. **Preuve d'impact ODD 12** — **certificat RSE** auditable (tonnes de matière vierge économisées, kg de CO₂ évités), utilisable dans les appels d'offres et rapports RSE.

---

## 6. SPÉCIFICATIONS DÉTAILLÉES PAR MODULE

### 6.1 Reconnaissance par photo (IA)
- Entrée : 1 à 5 photos + (optionnel) une phrase de contexte.
- Sortie JSON validée : `matiere` (acier | aluminium | inox | cuivre/laiton | bois | plastique | autre), `nuance_ou_essence` (optionnel), `forme` (profilé, tôle, barre, plaque, copeaux, palette, rouleau, vrac…), `etat` (neuf non utilisé | chute propre | légèrement oxydé | souillé), `poids_estime_kg` avec fourchette min/max, `dimensions_estimees`, `confiance` (0–1), `avertissements[]` (ex. « mélange de matières », « matière souillée »).
- **L'usine valide ou corrige** toujours ce que l'IA propose (écran de confirmation avec champs modifiables). **La pesée fait foi** : champ « poids réel » obligatoire avant paiement libéré.
- Si confiance < seuil (paramétrable) ou matière « autre » : bascule vers un formulaire manuel court.
- Pas de clé IA : mode dégradé avec formulaire pré-rempli par défaut.
- Journaliser les prédictions pour amélioration future (avec consentement dans les CGU).

### 6.2 Moteur de prix (tables modifiables par l'admin)
- Table `reference_prices` : `matiere`, `forme`, `prix_neuf_eur_t_min`, `prix_neuf_eur_t_max`, `prix_recycleur_eur_t_min`, `prix_recycleur_eur_t_max`, `source`, `date`, `statut` (À VALIDER / validé).
- Valeurs de départ (À VALIDER) : **acier** — neuf 750–1 000 €/t, reprise ferrailleur 110–190 €/t ; **aluminium** — le recycleur paie déjà près de 80 % du cours pour des profilés propres → l'avantage est faible, afficher un avertissement ; **bois et plastique** — l'usine paie souvent 150–250 €/t pour évacuer. Autres matières : créer les lignes vides à compléter.
- **Prix suggéré = prix du neuf (milieu de fourchette) × coefficient**, coefficient défaut **50 %**, borné **40 %–60 %**, ajustable par le vendeur dans ces bornes (au-delà : avertissement, pas blocage).
- Afficher au vendeur la **comparaison en direct** : « Au ferrailleur : X € — Avec La Bonne Chute : Y € nets (après commission) — Gain : Z € ». Exemple de référence à reproduire exactement dans un test : 20 t d'acier, ferrailleur 110–190 €/t → 2 200 à 3 800 € ; vente à 300–600 €/t → 6 000 à 12 000 € ; commission 6 % → 360 à 720 € ; net 5 640 à 11 280 € ; **gain 3 440 à 7 480 €/an**.
- Prévoir l'évolution : historique des prix de vente réels par matière (table + graphique admin) pour passer plus tard à un prix calculé sur l'historique.

### 6.3 Matching et alertes
- **Alertes acheteur** par matière + zone (rayon autour d'un point, défaut 50 km) + fourchette de quantité/prix. Notification e-mail + in-app, fréquence au choix (immédiate / quotidienne).
- À la publication d'un lot : calcul des acheteurs éligibles via PostGIS (`ST_DWithin`), tri par pertinence (proximité, matière recherchée, historique d'achat).
- **Catalogue / recherche** acheteur : filtres matière, forme, état, quantité, prix, distance ; vue liste + vue carte ; fiche lot détaillée (photos, fiche descriptive standard, distance, prix, note du vendeur).
- **Aide manuelle** (phase pilote) : back-office « matching assisté » où l'équipe voit les lots sans acheteur et peut notifier/appeler des acheteurs ciblés, avec journal des contacts.
- Un lot a un cycle de vie : `brouillon → publié → réservé → payé → à retirer/livré → réceptionné → clôturé`, plus `expiré`, `annulé`, `litige`.
- Expiration automatique des annonces sans acheteur après [30] jours avec relance du vendeur (baisser le prix, ajouter des photos).

### 6.4 Achat et paiement sécurisé (Stripe Connect)
- Onboarding vendeur Stripe Express (KYC géré par Stripe) intégré au parcours ; le vendeur peut publier avant, mais ne peut être payé qu'une fois Stripe validé.
- **L'acheteur paie le prix affiché + 6 % de frais de service** (que le vendeur soit abonné ou non). Exemple à tester : lot affiché 1 000 € → l'acheteur paie **1 060 €**.
- **Vendeur Essentiel :** commission vendeur 6 % → reçoit **940 €** ; La Bonne Chute garde **120 €**.
- **Vendeur abonné (Volume/Connecté) :** commission vendeur 0 % → reçoit **1 000 €** ; La Bonne Chute garde **60 €** (+ abonnement).
- Frais du prestataire de paiement (~1 % des ventes) : calculés et suivis en interne pour le tableau de bord admin.
- **Fonds retenus jusqu'à réception** : paiement capturé à l'achat, libéré au vendeur à la **confirmation de réception** par l'acheteur (ou automatiquement après [5] jours ouvrés sans litige).
- **Enlèvement direct** (≈ 70 % des transactions visées) : gratuit, l'acheteur vient avec son véhicule ; créneau d'enlèvement proposé/confirmé dans l'app. **Livraison intégrée** (≈ 30 %) : facturée **au prix du transporteur, sans marge** ; intégrer une interface « transporteur partenaire » (fournisseur abstrait + implémentation de démonstration) réservée automatiquement au moment du paiement.
- Remboursements/litiges via Stripe, pilotés depuis le back-office.
- Mode dégradé sans Stripe : « paiement simulé » clairement étiqueté, même machine d'états.

### 6.5 Abonnements, tarifs et facturation (Stripe Billing)
Grille **à valider auprès des usines** (stockée en base/config, jamais codée en dur) :

| | **Essentiel** | **Volume** | **Connecté** |
|---|---|---|---|
| Porte d'entrée | Photo / QR code | Import Excel / CSV | Connecteur ERP/MES (API) |
| Prix mensuel | 0 € | **159 €** | **299 €** |
| Frais d'installation | — | — | **1 500 €** (une fois) |
| Commission vendeur | **6 %** | 0 % | 0 % |
| Certificat RSE | Simple (tonnes réutilisées) | Complet (tonnes, CO₂, rapport appels d'offres) | Complet |

- **Acheteur :** pas d'abonnement, 6 % de frais de service ajoutés au prix affiché. Inscription et alertes gratuites.
- **Option certificat RSE complet seul** pour un vendeur Essentiel : **39 €/mois**.
- **Premier mois gratuit** sur les abonnements (paramètre activable/désactivable).
- Page « Mon abonnement » : changer de formule, voir la facturation, portail client Stripe, **simulateur de seuil** (« L'abonnement Volume devient plus rentable que la commission à partir de **2 650 € de ventes/mois** » — calculé par `159 / 0,06`).
- Inscription gratuite et dépôt d'annonce gratuits pour toutes les formules.
- Le plafonnement des fonctionnalités par formule est géré par un **système de droits (feature flags / entitlements)** lisible depuis un seul module.

### 6.6 Documents automatiques (PDF, un clic)
Générer, horodater, stocker (Storage privé, URL signées) et lier à la transaction :
1. **Entrée du registre chronologique des déchets** pour le vendeur (obligatoire pour tout producteur de déchets, conservation **≥ 3 ans**) — avec export CSV/PDF du registre complet sur une période.
2. **Certificat de cession** (vendeur → acheteur : matière, quantité réelle, prix, dates, identités, SIRET).
3. **Facture** (commission/frais de service La Bonne Chute) et récapitulatif de transaction ; numérotation séquentielle conforme, mentions légales françaises, TVA paramétrable.
4. **Bordereau de suivi (BSD) via l'API Trackdéchets** : traçabilité **volontaire** pour les déchets **non dangereux** (ne **jamais** le présenter comme obligatoire dans l'interface ou les textes ; l'obligation légale porte sur le **registre**). Implémenter un adaptateur Trackdéchets activable par clé API, avec mode « désactivé » par défaut et mode simulation.
5. **Texte d'avertissement juridique** : la qualification **déchet / sous-produit** d'une chute propre réutilisable doit être confirmée par un juriste ; prévoir deux jeux de modèles de documents (« déchet » et « sous-produit ») sélectionnables par lot et un champ `qualification_juridique` (par défaut : « à confirmer »).

### 6.7 Certificat d'impact RSE (ODD 12)
- Indicateurs par vendeur, par acheteur et globaux : **matière détournée de la benne (t)**, **matière vierge économisée (t = tonnes réutilisées, par matière)**, **émissions évitées (kg CO₂e)**, **distance moyenne vendeur↔acheteur (km)**, **revenus rendus aux PME (€ : ventes nettes de commission + coûts de benne évités)**.
- **Formule CO₂ évité :** `CO₂ évité = tonnes réutilisées × facteur d'émission de la matière neuve − émissions du transport`.
- Table `emission_factors` **modifiable** (matière, facteur kgCO₂e/t, source = Base Empreinte ADEME, date, statut **À VALIDER**). **Ne pas inventer de valeurs** : laisser les facteurs vides/« non renseigné » si inconnus ; le certificat affiche alors uniquement les tonnes et indique « CO₂ non calculé ». Facteur de transport paramétrable (kgCO₂e/t·km).
- **Méthode prudente et publiée** : page « Méthodologie » dans l'app et annexe dans chaque certificat, avec les limites (le gain n'est réel que si l'acheteur aurait acheté du neuf ; pour les métaux, gain mesuré par rapport au recyclage ; ce n'est **pas** un crédit carbone). Ne jamais écrire « certificat carbone » ni « documents obligatoires ».
- Deux niveaux : **Simple** (tonnes réutilisées) et **Complet** (tonnes, CO₂ évité, rapport PDF pour appels d'offres). PDF numéroté, avec **identifiant unique et page de vérification publique** (`/verifier/[id]`) pour l'auditabilité.
- Cibles ODD 12 affichées : **12.2** (gestion durable des ressources), **12.5** (réduction des déchets, réutilisation), **12.6** (inciter les entreprises à rendre compte).

### 6.8 Confiance, qualité et litiges
- **Photos obligatoires**, **fiche descriptive standard** (matière, nuance, forme, dimensions, état, poids, conditionnement : « palette filmée, matière triée et propre »).
- **Vérification d'identité et d'activité** des organisations (SIRET via API publique Sirene/annuaire des entreprises, code NAF, adresse) ; badge « vérifié » ; validation manuelle admin en cas d'échec.
- **Notation réciproque** vendeur/acheteur après transaction ; réputation visible sur les fiches.
- **Paiement bloqué jusqu'à réception.** Flux de litige : signalement avec photos → message au vendeur → arbitrage admin → remboursement total/partiel ou libération.
- **Anti-contournement** : coordonnées complètes révélées seulement après paiement ; le paiement sécurisé, les documents et le certificat n'existent que sur la plateforme ; CGU interdisant le contournement.
- Messagerie interne vendeur↔acheteur par lot, avec pièces jointes, modération et détection de coordonnées avant paiement (masquage).

### 6.9 Back-office administrateur
- Tableau de bord KPI : usines actives, vendeurs/acheteurs inscrits, lots publiés/vendus, **tonnes réutilisées**, volume des ventes via la plateforme (≠ chiffre d'affaires), **chiffre d'affaires La Bonne Chute** (commissions, abonnements, certificats seuls, connecteur), frais de paiement, **kg CO₂ évités**, délai moyen de vente, taux de lots sans acheteur, part enlèvement/livraison (cible 70/30), carte de densité vendeurs/acheteurs par bassin.
- Gestion : organisations (validation, suspension), lots, transactions, litiges, abonnements, tables de référence (prix, facteurs d'émission, grille tarifaire, rayon, seuils), modèles de documents, textes légaux, journal d'audit, export CSV de tout.
- Outil « matching assisté » (§ 6.3) et CRM léger de prospection (usines contactées, statut : à visiter / démo faite / inscrite / active) avec canal d'acquisition (visite d'usine, CCI/fédération, salon, éditeur ERP, bouche-à-oreille).
- Gestion des **régions** : une région a un nom, un périmètre, des transporteurs partenaires ; ouvrir une région = créer une entrée (déploiement région par région).

---

## 7. MODÈLE DE DONNÉES (à implémenter, à affiner si besoin)

Tables principales (toutes avec `id` uuid, `created_at`, `updated_at`, RLS) :
- `organizations` (raison sociale, SIRET, NAF, adresse, géolocalisation `geography(Point)`, can_sell, can_buy, plan, statut vérification, stripe_account_id, stripe_customer_id, région)
- `users`, `memberships` (rôle dans l'organisation), `api_keys`, `webhooks`
- `materials` (référentiel matières/formes), `reference_prices`, `emission_factors`
- `lots` (organisation vendeuse, matière, forme, nuance, état, quantité estimée, **poids réel**, prix demandé, prix suggéré, coefficient, adresse d'enlèvement, photos[], statut, qualification_juridique, source d'entrée : photo | excel | api, prédiction IA brute JSON, expiration)
- `lot_photos`, `import_batches` (fichier, mapping, erreurs)
- `buyer_alerts` (matière, rayon, point, fourchettes, fréquence)
- `transactions` (lot, acheteur, prix, frais acheteur, commission vendeur, frais paiement, mode logistique, statuts, ids Stripe, dates clés)
- `shipments` (transporteur, coût, suivi)
- `documents` (type, transaction, chemin Storage, numéro, hash)
- `registry_entries` (registre chronologique du déchet par vendeur)
- `impact_certificates` (organisation, période, tonnes, CO₂, niveau, identifiant de vérification publique)
- `messages`, `ratings`, `disputes`, `notifications`, `audit_log`
- `regions`, `partner_carriers`
- `prospects` (CRM interne)
- `settings` (rayon, commissions, frais acheteur, premier mois gratuit, seuils IA, délais auto-libération…)

Contraintes : montants en **centimes (entiers)**, devise EUR, quantités en kg avec conversion t/kg cohérente, fuseau Europe/Paris, dates ISO.

---

## 8. PARCOURS UTILISATEUR À IMPLÉMENTER ET TESTER (critères d'acceptation)

**Parcours A — Vendeur photo (le cœur du produit)**
Atelier de menuiserie aluminium/métallerie de 25 salariés, sans logiciel : inscription (SIRET → pré-remplissage) → onboarding en < 3 minutes → photo de la benne → l'IA reconnaît la matière, estime le poids, propose un prix → l'usine confirme/corrige → lot publié → un acheteur à 30 km reçoit l'alerte et achète en ligne → paiement sécurisé → documents générés → l'acheteur vient chercher la palette → confirmation de réception et pesée → paiement libéré → certificat d'impact mis à jour. **Objectif : tout le parcours vendeur tient en une photo et quelques clics.**

**Parcours B — Acheteur :** inscription → définir alertes (matière + zone) → recevoir une alerte → ouvrir la fiche lot → payer (prix + 6 %) → choisir enlèvement ou livraison → confirmer la réception → noter.

**Parcours C — Vendeur Volume :** import Excel hebdomadaire avec mapping et correction d'erreurs → publication en lot → commission 0 %.

**Parcours D — Vendeur Connecté :** création d'une clé API → `POST /api/v1/lots` → lot créé et publié → webhook `lot.sold` reçu et signé.

**Parcours E — Admin :** valider une organisation, ajuster un prix de référence, arbitrer un litige, ouvrir une région, exporter le registre.

**Tests chiffrés obligatoires (doivent passer) :**
- Lot 1 000 € : acheteur 1 060 €, vendeur Essentiel 940 €, plateforme 120 € ; vendeur abonné 1 000 €, plateforme 60 €.
- Seuil d'amortissement Volume : 159 / 0,06 = 2 650 €/mois.
- Exemple acier 20 t → gain 3 440 à 7 480 €/an (§ 6.2).
- Une chute à 51 km n'apparaît pas dans les alertes d'un acheteur à rayon 50 km ; à 49 km, si.
- Un lot ne passe pas en « payé » deux fois ; un paiement ne se libère pas sans réception ou délai.

---

## 9. SÉCURITÉ, CONFORMITÉ, DONNÉES

- **RLS strict** : une organisation ne voit que ses données ; l'acheteur ne voit les coordonnées exactes du vendeur qu'après paiement ; l'admin via rôle dédié et journal d'audit.
- **Confidentialité des données d'usine** : les volumes de rebuts révèlent des informations sur la production → ne jamais exposer de données nominatives agrégées ; CGU garantissant la confidentialité (surtout API/ERP).
- **RGPD** : consentement, mentions légales, politique de confidentialité, export et suppression des données, registre des traitements (modèle), minimisation, DPA modèle ; hébergement UE privilégié.
- Pages juridiques générées en **modèles à faire valider** (CGU/CGV marketplace, confidentialité, mentions légales, méthodologie impact) avec un bandeau « modèle à valider par un juriste ».
- Sécurité applicative : validation Zod de toutes les entrées, rate limiting, protection CSRF, en-têtes de sécurité, clés API hachées, secrets uniquement en variables d'environnement, webhooks Stripe vérifiés par signature, uploads limités (type/taille) et scannés côté type MIME.
- Paiement : **aucune donnée de carte** ne transite par nos serveurs (Stripe Elements/Checkout). Rappel : encaisser pour le compte d'un vendeur est une activité réglementée → passage obligatoire par Stripe Connect agréé.

---

## 10. PÉRIMÈTRE : MVP COMPLET MAINTENANT, EXTENSIONS PRÉPARÉES

**À livrer fonctionnel dès maintenant :** déclaration photo, import Excel/CSV, API + clés + webhooks, suggestion de prix par grille, alertes par matière et zone, aide au matching manuelle, paiement en ligne (Stripe test), documents (registre, cession, facture), certificat d'impact (tonnes ; CO₂ si facteurs renseignés), abonnements Essentiel/Volume/Connecté, notation, litiges, back-office, CRM prospects, carte.

**À préparer proprement (interfaces, flags, TODO documentés dans ROADMAP.md, désactivés par défaut) :** matching automatique avancé, prix calculé sur l'historique des ventes, lien Trackdéchets complet, connecteur d'un ERP spécifique (choix à faire), transporteurs réels, application mobile native/PWA installable (activer la **PWA** dès maintenant).

---

## 11. DONNÉES DE DÉMONSTRATION (seed)

Créer un jeu de données réaliste en **Alsace** (Strasbourg, Mulhouse, Colmar, Haguenau, Sélestat…) : ~15 vendeurs, ~15 acheteurs (certains les deux), ~40 lots (acier surtout, puis bois, plastique, surstocks, un peu d'aluminium), ~10 transactions à différents stades, 2 litiges, des avis, des prospects CRM, des certificats. Comptes de démo : `vendeur@demo`, `acheteur@demo`, `admin@demo` (mots de passe documentés dans le README, uniquement en environnement de démo, jamais en production). Entreprises **fictives**, aucune vraie raison sociale.

---

## 12. LIVRABLES ATTENDUS

1. **Code source complet**, structuré, commenté là où c'est utile, avec `README.md` : installation en 5 commandes, variables d'environnement (fichier `.env.example` exhaustif : Supabase, Stripe, Claude/IA, Resend, Trackdéchets, URL du site…), lancement local, déploiement Vercel + Supabase pas à pas, webhooks Stripe à configurer.
2. **Migrations SQL + seed** rejouables.
3. `DECISIONS.md` (hypothèses prises), `ROADMAP.md` (phases suivantes), `LIMITES.md` (ce qui reste à valider : juridique déchet/sous-produit, facteurs ADEME, prix, CGU), `ETAT.md` (état d'avancement pour reprendre sur un autre PC, voir § 13 bis).
4. **Documentation API** (OpenAPI) + collection de requêtes d'exemple.
5. **Tests** (unitaires + e2e) qui passent, et un script `npm run check` (lint + types + tests).
6. Un **guide de démo de 3 minutes** (script pas à pas du parcours A) pour le pitch.

---

## 13. ORDRE DE CONSTRUCTION RECOMMANDÉ

1. Squelette Next.js + Supabase + auth + organisations/rôles + RLS + design system.
2. Référentiels (matières, prix, facteurs) + moteur de prix + tests chiffrés.
3. Lots : déclaration photo (IA + mode dégradé), import Excel/CSV, API/clés/webhooks.
4. Catalogue, géo (PostGIS), alertes, carte, matching assisté.
5. Transactions + Stripe Connect + abonnements Stripe Billing + machine d'états + libération des fonds.
6. Documents PDF + registre + certificat d'impact + page de vérification publique.
7. Messagerie, notation, litiges, notifications, cron.
8. Back-office, KPI, CRM prospects, régions.
9. Seed, PWA, tests e2e, documentation, déploiement.

À chaque étape : l'app doit **compiler et tourner**. À la fin, exécute les tests, corrige tout, puis résume ce qui est livré, ce qui est en mode dégradé faute de clés, et ce qu'il reste à configurer.

---

## 13 bis. SAUVEGARDE GIT ET REPRISE SUR UN AUTRE ORDINATEUR (OBLIGATOIRE)

Je dois pouvoir continuer le projet sur un autre PC si tu n'as pas fini. Tu travailles donc **toujours dans un dépôt Git** et tu sauvegardes régulièrement :

1. **Dès le début :** `git init` (si besoin), branche `main`, remote `origin` = [URL DU DÉPÔT GIT]. Si aucun remote n'est configuré ou si l'accès échoue, tu me le dis immédiatement et tu continues à committer en local.
2. **Commits fréquents :** un commit à la fin de chaque étape du § 13 (et de chaque sous-module important), messages clairs au format `feat: …`, `fix: …`, `chore: …`.
3. **Push obligatoire à 80 % d'utilisation :** dès que tu estimes avoir consommé environ **80 % de ton quota d'utilisation / de ta limite de contexte ou de session** (ou dès que tu sens que tu ne pourras pas finir), tu **arrêtes la construction, tu fais un commit de sauvegarde et tu pousses sur `origin`** (`git push -u origin main`). Si tu ne peux pas mesurer précisément ton utilisation, pousse à chaque fin d'étape du § 13 et au moins toutes les [30] minutes de travail, de façon à ne jamais perdre plus d'une étape.
4. **Fichier `ETAT.md` à la racine, mis à jour avant chaque push :** ce qui est terminé (étapes du § 13 cochées), ce qui est en cours, ce qui reste à faire dans l'ordre, les commandes pour relancer l'app et les tests, les variables d'environnement manquantes, les bugs connus et la **prochaine action exacte** à faire. Quelqu'un (ou une autre IA) doit pouvoir reprendre le travail uniquement avec ce fichier + le présent prompt.
5. **Aucun secret dans Git :** `.gitignore` complet (`.env*`, clés, `node_modules`, `.next`, fichiers locaux), seul `.env.example` est versionné. Si tu détectes un secret dans l'historique, tu le signales.
6. **Le dépôt doit être repris à froid :** `git clone` → `npm install` → copie de `.env.example` en `.env` → migrations + seed → `npm run dev` doit suffire, c'est vérifié dans le README.
7. Quand tu as poussé, dis-moi clairement : « Sauvegarde poussée sur Git (commit [hash]) — étapes terminées : … — reste à faire : … ».

---

## 14. CE QU'IL NE FAUT PAS FAIRE

- Ne pas stocker, expédier ni détenir la matière ou les fonds : La Bonne Chute n'est **ni entrepôt, ni transporteur, ni banque**.
- Ne pas présenter le bordereau de suivi comme obligatoire pour les déchets non dangereux ; ne pas parler de « certificat carbone » ni de « crédit carbone ».
- Ne pas afficher de chiffre CO₂ sans facteur d'émission renseigné et sourcé.
- Ne pas coder en dur prix, commissions, rayons ou seuils.
- Ne pas laisser de données personnelles ou de vraies raisons sociales dans le seed.
- Ne pas livrer de fonctionnalités factices sans les signaler clairement dans `LIMITES.md`.

---

## 15. TRAJECTOIRE DE RÉFÉRENCE (pour dimensionner l'infrastructure et le tableau de bord, hypothèses à valider)

Lancement Alsace (≈ 7 908 établissements industriels, 121 693 salariés de l'industrie) ; hypothèse : 2 t/mois/usine à 450 €/t en moyenne soit ≈ 10 800 €/an de ventes par usine active ; commission moyenne ≈ 9 % ; ≈ 20 % de vendeurs abonnés faisant ≈ 50 % des ventes ; ouverture d'une nouvelle région par an puis deux par an ; objectif années 1 → 5 : de quelques dizaines à plusieurs centaines/milliers d'usines actives et de centaines à des dizaines de milliers de tonnes réutilisées. Dimensionner pour **plusieurs milliers d'organisations et des dizaines de milliers de lots**, sans surdimensionner l'infrastructure au départ.

---

**Commence maintenant. Livre l'application complète en suivant l'ordre du § 13, sans me demander de confirmation, en notant tes hypothèses dans DECISIONS.md, et en sauvegardant sur Git selon le § 13 bis (push obligatoire à 80 % d'utilisation).**
