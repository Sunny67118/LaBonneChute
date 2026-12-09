# COMPLÉMENT DE PROMPT N°2 — Améliorations produit, abonnements, Gemini, QR code et cybersécurité

> À donner à l'agent **en plus** du maxi prompt et du complément UI/UX (espace unique Vendre/Acheter). En cas de conflit, **ce complément prévaut** pour les points qu'il traite. Il contient 9 chantiers (A à I) et un chantier transversal de tests.
> Même mode de travail que d'habitude : audit rapide de l'existant avant de coder, **aucune régression**, tests qui passent, hypothèses notées dans `DECISIONS.md`, **commits fréquents et push Git selon le § 13 bis du maxi prompt** (push obligatoire à 80 % d'utilisation, `ETAT.md` à jour), branche `feat/ameliorations-2`.
> **Ordre de priorité si tu dois arbitrer : I (cybersécurité et Git) → C (abonnements) → A/F (photos) → H (Gemini) → le reste.**

---

## A. VRAIES PHOTOS SUR TOUTES LES ANNONCES

**Problème :** aujourd'hui, les cartes du catalogue affichent une pastille de matière sur fond gris au lieu d'une photo.

**À faire :**
1. **Partout où un lot est affiché** (catalogue, carte, fiche lot, tableaux de bord, mes lots, mes achats, alertes, e-mails, documents, messages), afficher la **première photo réelle du lot** (la photo de couverture). L'illustration SVG par matière n'est qu'un **repli** quand aucune photo n'existe (cas des anciens lots), avec une mention discrète « Photo non fournie ».
2. **Pipeline d'images** : à l'envoi, générer automatiquement des **miniatures et variantes** (≈ 400, 800, 1600 px de large) en **WebP/AVIF**, calculer un **flou de pré-chargement** (blur placeholder), conserver le ratio, `next/image` avec chargement différé, cartes sans décalage de mise en page. Stockage dans un **bucket privé** avec URL signées de courte durée pour les fichiers originaux ; variantes publiques de lots publiés servies par une route contrôlée.
3. **Données de démonstration (seed) :** chaque lot du seed doit avoir **au moins 1 photo réelle**. Règles : **ne jamais copier d'images trouvées au hasard sur le web**. Utiliser soit (a) des photos que **je fournis** dans `/seed/photos/` (dossier à créer, avec un fichier `README` expliquant comment les ajouter), soit (b) uniquement des photos sous licence explicitement libre (CC0, ou licence d'un site de photos libres autorisant l'usage commercial), **téléchargées dans le dépôt** avec un fichier `seed/photos/CREDITS.md` (auteur, source, licence). Ne **jamais** faire de lien direct vers des images externes. Si aucune photo n'est disponible, le seed utilise le repli SVG et l'agent l'indique clairement dans `LIMITES.md` (pas de fausses « photos »).
4. Cohérence : la photo d'un lot « acier profilé » du seed doit montrer de l'acier profilé, etc. (nommer les fichiers par matière/forme et les associer logiquement).

**Critère d'acceptation :** aucune carte de lot de l'application n'affiche plus un simple rectangle gris avec un nom de matière quand une photo existe ; test e2e qui vérifie la présence d'un `<img>` réel sur chaque carte du catalogue seedé.

---

## B. PROFILS CLIQUABLES ET RÉACTIONS PAR EMOJI DANS LES MESSAGES

### B1. Profils cliquables depuis la conversation
- Dans toute conversation (messagerie, fil d'un lot, litige), **le nom et l'avatar de l'interlocuteur et de son organisation sont cliquables**. Au clic : **tiroir de profil** (sans quitter la conversation) avec un lien « Voir la page complète » vers `/organisations/[id]`.
- **Profil public d'une organisation** : nom, logo/initiales, badge **« Vérifié »**, ville et zone (**jamais l'adresse exacte ni les coordonnées avant paiement**), date d'inscription, **note moyenne et avis**, nombre de transactions réalisées, matières vendues/recherchées, **lots actuellement en ligne** (cartes avec photo), certificat d'impact (chiffres publics), délai moyen de réponse.
- Le profil respecte les **règles de confidentialité existantes** (RLS) : seules les informations destinées à être publiques sont visibles ; e-mail et téléphone n'apparaissent **jamais** avant paiement.
- Aussi cliquable : le nom du vendeur sur les cartes de lot et les fiches, et le nom de l'acheteur dans les transactions.
- Accessibilité : éléments cliquables = vrais liens/boutons, focus visible, tiroir avec gestion du focus et fermeture au clavier (Échap).

### B2. Réactions par emoji sur les messages
- Chaque message peut recevoir des **réactions emoji** : survol (desktop) ou appui long (mobile) → **barre de réactions rapide** (👍 ✅ 🙏 👀 ❤️ 😂 par défaut) + bouton « + » ouvrant un **sélecteur complet** d'emoji.
- Un utilisateur peut **ajouter ou retirer** sa réaction (bascule) ; plusieurs emoji différents par message autorisés ; **une même réaction par utilisateur et par message** (contrainte d'unicité).
- Affichage : **puces de réaction regroupées avec compteur** sous le message ; info-bulle listant qui a réagi ; la puce de l'utilisateur est mise en évidence.
- **Temps réel** (Supabase Realtime) : les réactions apparaissent sans recharger ; animation courte et sobre (petit rebond, respect de `prefers-reduced-motion`).
- Données : table `message_reactions` (`message_id`, `user_id`, `emoji`, `created_at`, unique sur les trois premiers), **RLS** : seuls les participants de la conversation peuvent lire/écrire ; **validation côté serveur** que la valeur est un emoji valide (liste blanche de caractères emoji, longueur bornée) — jamais de HTML ni de texte libre.
- Notification discrète (optionnelle, désactivable) quand quelqu'un réagit à votre message.
- Rappel : la règle « pas d'emoji comme icônes d'interface » reste valable ; les emoji ne servent ici qu'au **contenu des réactions**.

---

## C. CHANGEMENT D'ABONNEMENT : COHÉRENCE DES OPTIONS ET DES COMMISSIONS (SUJET CRITIQUE)

### C0. BUG CONSTATÉ À CORRIGER EN PREMIER

**Symptôme :** quand je change de formule (par exemple de la 1re à la 2e, **Essentiel → Volume**), **les frais de transaction restent inchangés** (la commission ne passe pas à 0 %).

**Méthode obligatoire :**
1. **Écris d'abord un test qui échoue** reproduisant le bug (organisation Essentiel → passage à Volume → nouvelle transaction → commission vendeur attendue = 0 %).
2. **Cherche la cause racine** dans tout le code (recherche des taux codés en dur : `0.06`, `6`, `600`, `commission`, `fee`, `service_fee`) et vérifie notamment : (a) la formule affichée/utilisée vient-elle d'un champ obsolète (`organizations.plan`) non mis à jour après le changement ou après le webhook Stripe ; (b) les frais sont-ils **calculés et stockés au moment de la publication du lot** (valeur périmée) au lieu d'être **recalculés à l'achat** ; (c) le **mode sans Stripe / paiement simulé** met-il à jour l'abonnement sans mettre à jour les droits ; (d) un **cache** (page, requête, session) renvoie-t-il l'ancienne formule ; (e) plusieurs implémentations différentes du calcul (interface, API, checkout, documents) ; (f) le webhook n'est-il pas reçu/traité.
3. **Distinguer les deux frais (important) :**
   - **Commission vendeur** : **6 % en Essentiel, 0 % en Volume et Connecté**. C'est elle qui doit changer avec la formule.
   - **Frais de service acheteur : 6 %, pour tous les achats, quelle que soit la formule du vendeur** (c'est voulu et documenté sur la page Tarifs). **Il ne doit donc pas disparaître** quand le vendeur passe en Volume. Vérifie que l'interface **explique clairement cette différence** (libellés « Commission vendeur » / « Frais de service acheteur », et dans la fiche lot « Prix affiché + 6 % de frais de service = total »), pour éviter qu'un frais qui reste soit pris pour un bug.
   - Si le constat portait en réalité sur un autre frais (par exemple le frais de paiement de ~1 %, qui lui aussi reste, car il est prélevé par le prestataire de paiement et suivi en interne), le signaler dans `DECISIONS.md` et l'afficher distinctement dans l'espace admin, jamais chez le vendeur.
4. **Corrige à la racine** en supprimant les calculs dupliqués : tout passe par `getEntitlements` et `computeFees` (voir C1). **Ne stocke jamais de frais dérivés sur un lot publié** : le net vendeur se **recalcule à l'affichage** avec les droits actuels ; seul le **snapshot de la transaction** est figé à la création.
5. Vérifie le résultat **dans l'interface** (lot déjà publié : le net vendeur et l'estimation affichée passent de 940 € à 1 000 € pour un lot à 1 000 € dès le changement de formule, sans recharger la page) et par le **test de non-régression** ajouté à la suite de tests.

### C1. Principe : une seule source de vérité
- Le **statut d'abonnement fait foi côté Stripe** (webhooks `customer.subscription.created/updated/deleted`, `invoice.paid`, `invoice.payment_failed`). Les webhooks sont **vérifiés par signature** et **idempotents** (table `processed_webhook_events`).
- Créer **deux modules uniques**, utilisés *partout* (interface, API, Stripe, documents, factures, e-mails, tests) :
  - `getEntitlements(organisation)` → renvoie les droits : `canPhoto`, `canExcelImport`, `canApiErp`, `rseLevel` (simple | complet), `sellerCommissionRate`, `buyerFeeRate`, `canUseWebhooks`, etc.
  - `computeFees(amount, entitlements)` → renvoie prix, frais acheteur, commission vendeur, net vendeur, part plateforme, en **centimes entiers**.
  Aucun taux ni droit n'est **recalculé ailleurs ni codé en dur**. Les taux (6 % / 0 %, 6 % acheteur) viennent de la table `settings` / grille tarifaire.

### C2. Règles de bascule (à implémenter exactement)
- **Montée en gamme (Essentiel → Volume/Connecté, Volume → Connecté) :** effective **immédiatement** (facturation au prorata gérée par Stripe) ; les **nouvelles** transactions passent **tout de suite** à 0 % de commission vendeur ; les nouvelles options se débloquent **sans rechargement** de page.
- **Descente en gamme (ou annulation) :** effective **à la fin de la période déjà payée** (message explicite : « Vous gardez Volume jusqu'au JJ/MM/AAAA »). À la date d'effet, les droits et la commission **reviennent automatiquement** (ex. 6 % en Essentiel). Afficher l'**échéance** et permettre de **annuler la descente** avant cette date.
- **Défaut de paiement :** période de grâce de [7] jours avec bandeau d'alerte, puis retour automatique à Essentiel ; e-mail à chaque étape.
- **Premier mois gratuit** (essai) : les droits de la formule choisie sont actifs pendant l'essai ; le retour à Essentiel est automatique si l'essai n'est pas converti.
- **Option « Certificat RSE complet seul » (39 €/mois)** gérée comme un **module complémentaire** distinct, combinable avec Essentiel.
- **Capture des conditions à la commande :** à la création d'une transaction, **figer** (`commission_rate_bps`, `buyer_fee_bps`, `plan_at_purchase`, `entitlements_snapshot`) dans la transaction. Un changement d'abonnement **ne modifie jamais** une transaction déjà créée (paiement, facture, certificat de cession et libération des fonds utilisent le snapshot).
- **Effets d'une descente** : l'**import Excel** et l'**accès API/webhooks** sont **suspendus** (pas supprimés : clés désactivées, webhooks en pause, données conservées, réactivation automatique à la remontée) ; les lots déjà publiés restent en ligne ; une alerte claire prévient **avant** la confirmation de la descente de ce qui sera désactivé.
- **Journal d'audit** de chaque changement (qui, quand, ancienne/nouvelle formule, source : utilisateur, Stripe, admin). Un admin peut **forcer** une formule (essai, geste commercial) avec motif obligatoire, également journalisé.

### C3. Mise à jour immédiate de l'interface
- Après un changement, **tout se met à jour sans rechargement** : barre latérale, page « Déclarer des chutes », bandeaux, calculs du **prix net vendeur**, page d'abonnement. Utiliser l'invalidation de cache (revalidation par tag) et un événement temps réel pour les autres onglets ouverts.
- Partout où le vendeur voit un montant « net », il est calculé via `computeFees` avec ses droits **actuels** (et le snapshot pour les transactions déjà créées).

### C4. Page « Déclarer des chutes » : modes d'ajout selon la formule
**Problème actuel :** pour choisir « Import Excel » ou « Connecteur ERP », il faut repasser par l'accueil vendeur.
**À faire :** la page **Déclarer des chutes** (`/app/vendre/declarer`) affiche **directement et en haut** un **sélecteur de mode d'ajout** à trois onglets :
1. **Photo / QR** — toujours disponible.
2. **Import Excel / CSV** — disponible à partir de Volume.
3. **API / Connecteur ERP** — disponible avec Connecté.
- Un mode **non inclus** reste **visible mais verrouillé** (icône cadenas, info-bulle « Inclus dans la formule Volume ») avec un bouton **« Passer à Volume »** qui ouvre le changement de formule **en contexte** (tiroir), puis **ramène l'utilisateur sur le même onglet, déjà déverrouillé**.
- Le mode **mémorise** le dernier utilisé (par utilisateur). Le tableau de bord vendeur propose des raccourcis vers chaque mode disponible, mais **ils ne sont plus nécessaires** pour y accéder.
- L'onglet API affiche : clés (créer/révoquer), exemples de requêtes, URL de documentation, état des webhooks. L'onglet Excel : modèle téléchargeable, zone de dépôt, mapping de colonnes, aperçu des erreurs, historique des imports.

### C5. Tests obligatoires (matrice)
- Pour chaque formule (Essentiel, Volume, Connecté, + option RSE), vérifier : modes d'ajout visibles/verrouillés, commission appliquée, certificat RSE (simple/complet), accès API/webhooks.
- Scénarios : montée immédiate → commission 0 % sur la **prochaine** transaction ; descente programmée → droits conservés jusqu'à l'échéance puis retour à 6 % ; annulation de descente ; défaut de paiement + grâce ; essai gratuit ; transaction créée **avant** un changement conserve ses taux ; webhook rejoué deux fois = un seul effet ; webhook à signature invalide = rejeté.
- Tests chiffrés inchangés : lot affiché 1 000 € → acheteur 1 060 € ; vendeur Essentiel 940 € ; vendeur abonné 1 000 €.
- **Test du bug C0 :** organisation Essentiel qui passe à Volume (avec et sans Stripe réel, y compris en mode « paiement simulé ») → la **commission vendeur** de la transaction suivante est **0 %**, le **frais de service acheteur reste 6 %**, et l'interface affiche les bons montants **sans rechargement**.

---

## D. LOGO OFFICIEL « LA BONNE CHUTE » PARTOUT

Le logo défini par l'équipe se trouve dans le dossier Drive du projet, sous-dossier **« Logo et bannière »** : `logo_la_bonne_chute.svg`, `logo_la_bonne_chute.png`, `logo_la_bonne_chute_black.svg`, `banniere_la_bonne_chute_white.png`, `banniere_la_bonne_chute_black.png`. **Ces cinq fichiers doivent être copiés dans `/public/brand/`** (c'est à moi de les y déposer ; si l'agent ne les trouve pas, il le signale et utilise un repli neutre clairement indiqué, sans inventer un logo).

À faire :
1. **Inspecter** les fichiers (couleurs, fond) et choisir automatiquement la **bonne variante selon le thème** (clair/sombre) pour garantir le contraste.
2. Remplacer le logo actuel **partout** : en-tête public et connecté, connexion/inscription, pied de page, états vides, **e-mails**, **tous les PDF** (documents, factures, certificats, registre), page de vérification publique des certificats, **favicon**, **icônes PWA** (192/512 et version « maskable »), `apple-touch-icon`, **image de partage** (Open Graph / Twitter) construite à partir de la bannière, écran de démarrage PWA.
3. Ne **jamais** déformer, recolorer arbitrairement ni ajouter d'effet au logo ; respecter une **zone de protection** et une taille minimale ; logo en SVG partout où c'est possible.
4. Ajouter une page interne `/design/marque` (usage du logo, variantes, tailles minimales).

---

## E. ESPACE ADMIN : DÉCONNEXION, SORTIE ET COULEUR DU THÈME

**Problèmes :** impossible de se déconnecter ni de quitter l'admin ; pas de choix de thème.

**À faire :**
1. **Menu profil dans l'en-tête admin** (comme dans l'espace utilisateur) avec : nom et rôle, **« Se déconnecter »**, **« Quitter l'administration »** (retour vers `/app`), **choix du thème** (Système / Sombre / Clair), lien vers sa sécurité (mot de passe, double authentification).
2. La **déconnexion** invalide la session côté serveur, supprime les cookies et renvoie vers `/connexion` ; option « **Se déconnecter de tous les appareils** ».
3. **Sélecteur de thème** dans l'admin, mémorisé par utilisateur (base + préférence locale), **appliqué sans scintillement au chargement**. *(Interprétation retenue pour « choisir la couleur du système » : le thème clair/sombre/système. Si l'agent voit ici un besoin de couleur d'accent personnalisable, il le propose dans `DECISIONS.md` sans l'implémenter.)*
4. **Session admin plus stricte** : expiration par inactivité (≈ 30 min) avec avertissement avant déconnexion, et **réauthentification** pour les actions sensibles (voir chantier I).
5. Le thème choisi s'applique aussi à tout l'espace connecté (un seul réglage utilisateur, commun à l'admin et à `/app`).

---

## F. PLUSIEURS PHOTOS PAR ANNONCE (1 OBLIGATOIRE)

- Dans « Déclarer des chutes » (mode Photo), l'utilisateur ajoute **de 1 à 8 photos** par lot. **Au moins 1 photo est obligatoire** : le bouton « Continuer » reste désactivé avec un message clair (« Ajoutez au moins une photo »), et la **règle est aussi vérifiée côté serveur et dans l'API** (rejet avec message explicite).
- Sources : **appareil photo** (sur smartphone, ouverture directe de la caméra arrière) et **galerie / fichiers**, plusieurs sélections à la fois, **glisser-déposer** sur ordinateur.
- Gestion : **miniatures avec progression d'envoi**, **réordonner** par glisser-déposer, définir la **photo de couverture** (la première par défaut), **supprimer**, **recadrer/pivoter** légèrement (au minimum rotation), compression côté client avant envoi (taille max d'un fichier ≈ 10 Mo avant compression), indication « photo trop sombre/floue » si détectable simplement.
- **Formats iPhone (HEIC/HEIF)** : accepter et **convertir en JPEG/WebP côté serveur** (ou client) de façon fiable ; tester avec de vrais fichiers HEIC. Orientation EXIF corrigée **avant** suppression des métadonnées.
- Toutes les photos sont envoyées à l'**analyse IA** (chantier H), qui les considère ensemble. Elles sont toutes visibles dans la **galerie de la fiche lot** (zoom, miniatures, navigation clavier/gestuelle).
- Les photos peuvent être **ajoutées ou retirées après publication** tant que le lot n'est pas réservé (en gardant toujours au moins 1 photo). L'import Excel et l'API acceptent une **liste d'URL ou de fichiers** (1 minimum pour publier ; sinon le lot reste en brouillon).
- Sécurité des uploads : voir chantier I (types vérifiés par contenu, taille, suppression des métadonnées de localisation).

---

## G. QR CODE SUR L'ACCUEIL POUR OUVRIR LE SITE DEPUIS UN IPHONE

**Objectif :** ouvrir le site **sur son téléphone sans taper l'adresse** (plus pratique ensuite pour déclarer des chutes avec l'appareil photo).

**À faire :**
1. **QR code sur la page d'accueil publique** (visible **avant la connexion**) : un encart « **Ouvrir sur mon téléphone** » avec le QR et le texte « Scannez avec l'appareil photo de votre iPhone ». Il sert **uniquement à ouvrir le site sur le téléphone sans taper l'adresse** : il pointe vers l'**URL canonique de l'accueil**, **toujours en HTTPS**. Placement : section visible mais discrète de l'accueil (par exemple près du hero ou avant le pied de page), masqué sur mobile (inutile quand on est déjà sur le téléphone). Optionnel : le même encart dans le pied de page.
2. Génération **côté serveur ou par bibliothèque QR** (pas de service externe tiers qui verrait les URL), SVG net, **niveau de correction d'erreur élevé**, logo éventuel au centre **petit** (la lisibilité prime), marge blanche suffisante. Optionnel : version imprimable A6 « Scannez pour ouvrir La Bonne Chute ».
3. Expérience iPhone : l'ouverture par l'**appareil photo iOS** ouvre l'accueil ; ensuite le parcours normal (connexion puis « Déclarer »). Prise de photo via la caméra arrière (`capture="environment"`), **PWA installable** (« Ajouter à l'écran d'accueil » avec explication en 2 étapes pour Safari), interface testée sur Safari iOS (barre d'adresse mobile, zones sûres, clavier).
4. **Sécurité :** le QR est **un simple lien public**, **sans jeton ni information de session**. **Supprime toute idée de QR « pré-authentifié »** qui aurait été mentionnée dans le maxi prompt (à propos d'un QR par atelier) : aucun QR ne doit permettre d'agir au nom d'une entreprise sans connexion.
5. Tests : le QR décodé donne exactement l'URL de l'accueil en HTTPS ; il apparaît sur l'accueil public sur grand écran ; il ne contient aucun paramètre ni jeton.

---

## H. ANALYSE DES PHOTOS PAR L'API GEMINI

**Objectif :** analyser les photos de façon **plus précise** à l'ajout d'un lot en utilisant l'API **Gemini** (Google).

### H1. Intégration et gestion de la clé
- Variable d'environnement **`GEMINI_API_KEY`** (côté **serveur uniquement**, **jamais** `NEXT_PUBLIC_`, jamais dans le dépôt, jamais dans un log, jamais renvoyée au navigateur). Variable **`GEMINI_MODEL`** : identifiant d'un **modèle multimodal Gemini récent** (l'agent **vérifie la documentation officielle** de Google pour choisir l'identifiant valide du moment — ne pas supposer un nom de mémoire — et le rend **configurable**). Variable **`AI_PROVIDER`** (`gemini` par défaut, `claude`, `none`).
- **Abstraction de fournisseur** : une interface unique `analyzeLotPhotos(photos, context)` avec des adaptateurs `gemini`, `claude` (existant, conservé comme repli si sa clé existe) et `manual` (formulaire sans IA). **Ordre de repli** : Gemini → autre fournisseur configuré → saisie manuelle assistée. L'app **fonctionne sans aucune clé**.
- C'est moi qui renseigne la clé dans les **variables d'environnement Vercel** (et un fichier `.env.local` non versionné en local). **Ne jamais me demander de la coller dans le chat ni dans le dépôt.** Documenter la procédure dans le README.

### H2. Analyse plus précise
- Envoyer **toutes les photos du lot** (limiter à un nombre raisonnable, ex. 6 les mieux exposées/les plus grandes) **dans un seul appel**, après redimensionnement (≈ 1 600 px max de côté) et **suppression des métadonnées**.
- Utiliser la **sortie structurée** (JSON conforme à un schéma, validé par Zod côté serveur) avec, pour chaque champ, une **valeur et un niveau de confiance** : `matiere`, `nuance_ou_essence`, `forme`, `etat`, `dimensions_estimees`, `quantite_ou_nombre_de_pieces`, `poids_estime_kg` (**fourchette min/max**, avec la méthode d'estimation et les repères visibles utilisés : palette standard, pièce de référence, benne…), `conditionnement`, `avertissements[]` (mélange de matières, souillure, corrosion, danger apparent, photo insuffisante), `questions_a_poser[]` (ex. « Quelle est la nuance exacte ? », « Peut-on peser la palette ? »), et des **zones détectées** (cadres normalisés autour des pièces reconnues) pour alimenter l'animation d'analyse de l'interface.
- **Prompt système en français**, précis : rôle d'expert matériaux industriels, ne **jamais inventer** (« inconnu » + faible confiance si incertain), **ne pas estimer un poids sans repère** (le dire), distinguer chute réutilisable vs déchet à évacuer, ne jamais conclure sur le **caractère déchet/sous-produit** ni sur la **dangerosité** (renvoyer vers l'avertissement juridique).
- **Pré-remplissage + validation humaine** : l'utilisateur confirme ou corrige chaque champ ; **la pesée réelle fait foi**. Les écarts entre prédiction IA et valeurs finales sont journalisés (avec consentement existant) pour mesurer la précision.
- **Analyse incrémentale** : si l'utilisateur ajoute/retire des photos, relancer l'analyse sans tout recommencer ; cache par empreinte de photos pour éviter les appels inutiles.

### H3. Robustesse, coûts et confidentialité
- Délai maximal (≈ 25 s) avec **état d'attente animé** et possibilité de continuer en saisie manuelle ; **nouvelles tentatives limitées** avec attente progressive ; erreurs de quota/clé invalide traduites en messages clairs (« L'analyse automatique est momentanément indisponible, vous pouvez compléter à la main »).
- **Limites d'usage** par organisation (par jour/mois) et plafond global configurable, **compteur d'appels et de coûts estimés** dans l'admin (page « IA » avec journal, taux d'erreur, précision mesurée, bouton de test avec une photo).
- **Traiter la sortie du modèle comme non fiable** : validation stricte du schéma, bornes de valeurs, aucun HTML ou lien accepté. **Attention à l'injection par l'image** : du texte écrit sur une photo ne doit jamais être exécuté comme instruction ; le prompt le précise et la sortie est de toute façon bornée par le schéma.
- **Confidentialité :** informer clairement l'utilisateur que les photos sont envoyées à un **prestataire d'analyse (Google)** ; la **case de consentement** existante couvre l'amélioration de la reconnaissance, mais l'**envoi pour analyse** est mentionné dans les CGU et la politique de confidentialité. Envoyer **uniquement** les photos et un contexte minimal (jamais SIRET, nom, adresse, e-mail). Noter dans `LIMITES.md` : **vérifier les conditions de traitement des données de l'offre Gemini utilisée** (les offres gratuites et payantes n'ont pas les mêmes garanties sur la réutilisation des données) et préférer une offre qui n'utilise pas les données pour entraîner les modèles.
- Tests : réponse simulée valide, invalide, trop lente, quota dépassé, clé absente ; test de non-fuite de la clé dans le bundle client.

---

## I. CYBERSÉCURITÉ RENFORCÉE ET ZÉRO DONNÉE SENSIBLE DANS GIT (PRIORITÉ ABSOLUE)

### I1. Rien de sensible ne doit jamais être publié dans Git
1. **Dépôt privé** : vérifier dans le README et `SECURITY.md` que le dépôt GitHub est en **privé** ; si l'agent ne peut pas le vérifier, il le rappelle en tête de `ETAT.md`.
2. **`.gitignore` strict** : `.env`, `.env.*` (sauf `.env.example`), `*.pem`, `*.key`, clés de service, dossiers `.vercel`, `node_modules`, `.next`, sauvegardes de base de données, exports de données, fichiers de résultats de tests contenant des données réelles.
3. `.env.example` : **uniquement des noms de variables avec valeurs vides ou factices manifestes** (`votre_cle_ici`), jamais de vraie valeur.
4. **Détection automatique de secrets** : hook **pre-commit** (gitleaks ou équivalent) **et** étape **CI GitHub Actions** qui bloque la fusion si un secret est détecté ; activer **GitHub Secret Scanning + Push Protection** (instructions dans `SECURITY.md`), **Dependabot** et **CodeQL**.
5. **Audit de l'historique Git existant** dès le début : analyser **tout l'historique** à la recherche de secrets (clés Stripe, Supabase `service_role`, Gemini, Resend, mots de passe, jetons, URL de base de données). Écrire le résultat dans `docs/AUDIT-SECRETS.md` **sans y recopier les valeurs trouvées**. **Si un secret a été commité : le considérer comme compromis → le révoquer et le régénérer immédiatement** (c'est la vraie correction), puis seulement ensuite nettoyer l'historique (`git filter-repo`) et me le dire clairement.
6. **Aucune donnée réelle** dans le dépôt : pas de vraies raisons sociales, SIRET, e-mails, photos de personnes, exports de base. Le seed ne contient que des **données fictives**.
7. **Comptes de démonstration (décision actuelle : on les garde) :** le site n'est **pas encore déployé en production officielle**. Les comptes de démo (`vendeur@demo`, `acheteur@demo`, `mixte@demo`, `admin@demo`) et leur mot de passe de démo **restent affichés sur la page de connexion et dans le seed** : **ne rien changer à ce comportement maintenant**. Ce sont uniquement des données fictives. En revanche, **prépare le terrain pour plus tard** sans l'activer : un drapeau **`DEMO_MODE`** (valeur **`true` par défaut tant que je ne l'ai pas changée**) qui pilote l'affichage du panneau de démo et la création des comptes de démo. Ajoute dans la **checklist de mise en production** (`SECURITY.md`) la ligne « Avant la mise en production officielle : passer `DEMO_MODE=false`, supprimer les comptes de démo, créer le premier administrateur avec `npm run create-admin` (mot de passe généré, jamais codé en dur) ». Ne pas empêcher le fonctionnement actuel.
8. **Séparation stricte des secrets :** la clé `service_role` Supabase, les clés Stripe secrètes, la clé Gemini et les secrets de webhook n'existent **que côté serveur** ; un **test CI** analyse le build client (`.next/static`) et **échoue** si un motif de secret ou une variable serveur y apparaît.

### I2. Durcissement de l'application
- **En-têtes HTTP de sécurité** : Content-Security-Policy stricte (avec nonces, sans `unsafe-inline` si possible), HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` (caméra autorisée uniquement pour notre origine), protection contre l'intégration en cadre (`frame-ancestors 'none'`).
- **Authentification** : mots de passe d'au moins **12 caractères** avec vérification contre les mots de passe compromis (méthode à anonymat k, sans transmettre le mot de passe), **limitation de débit** et verrouillage progressif sur connexion/lien magique/réinitialisation, **messages identiques** que le compte existe ou non (pas d'énumération de comptes), cookies de session `HttpOnly` + `Secure` + `SameSite`, **rotation de session** à la connexion, déconnexion de tous les appareils, expiration par inactivité. **Double authentification (TOTP) obligatoire pour les administrateurs** et proposée à tous.
- **Contrôle d'accès** : **RLS** sur toutes les tables, **tests automatisés d'accès croisé** (une organisation A ne peut lire/modifier aucune donnée d'une organisation B : lots brouillons, transactions, documents, messages, réactions, clés API, factures), vérification systématique des droits côté serveur sur chaque route et action serveur (**pas de confiance dans l'interface**), prévention des **IDOR** (identifiants non devinables, contrôle de propriété), admin protégé par rôle **et** vérification serveur.
- **Entrées et sorties** : validation **Zod** de toute entrée ; **protection XSS** (échappement, aucune injection HTML brute ; les messages et noms sont rendus comme du texte ; réactions limitées à une liste d'emoji valides) ; protection **CSRF** pour les actions sensibles ; protection **SSRF** (les appels sortants — SIRET, géocodage, transporteurs, webhooks — vers des **hôtes autorisés** ; webhooks utilisateur : refuser les adresses internes/privées) ; en-têtes `Cache-Control` adaptés aux pages privées.
- **Uploads de photos** : **types vérifiés par le contenu** (octets magiques), pas seulement l'extension ; liste blanche (JPEG, PNG, WebP, HEIC) ; **taille et nombre limités** ; **ré-encodage** de chaque image (supprime les charges cachées) ; **suppression de toutes les métadonnées EXIF, en particulier la position GPS** (les photos prises en atelier ou à domicile ne doivent jamais divulguer leur emplacement exact) ; **aucun SVG fourni par un utilisateur** ; noms de fichiers générés côté serveur ; buckets **privés** + URL signées courtes.
- **API publique** : clés **hachées** en base (affichage unique à la création, préfixe identifiable), portées (scopes) minimales, **limitation de débit** par clé, révocation immédiate, journal des appels ; webhooks sortants **signés (HMAC)** avec horodatage anti-rejeu ; webhooks entrants (Stripe) **vérifiés par signature**.
- **Journalisation et données** : journal d'audit des actions sensibles (connexion admin, changement de formule, accès aux données, export, suppression, litige) ; **logs sans secrets ni données personnelles** (masquage automatique) ; pages d'erreur sans trace technique ; **sauvegardes** documentées ; **RGPD** (export et suppression de compte, conservation limitée).
- **Chaîne d'approvisionnement** : fichier de verrouillage des dépendances, `npm audit` en CI, mises à jour automatiques de sécurité, aucune dépendance inutile, vérification des licences.
- **Réauthentification** (mot de passe ou code TOTP) requise pour : changement d'e-mail/mot de passe, création/révocation de clé API, changement de formule, export de données, actions admin destructrices.
- **Fichier `/.well-known/security.txt`** (contact de signalement) et page « Sécurité » courte.

### I3. Livrables de sécurité
- `SECURITY.md` (politique, comment signaler, procédure de rotation des secrets, activation du secret scanning, checklist de déploiement), `docs/AUDIT-SECRETS.md`, `docs/MODELE-DE-MENACES.md` (acteurs, actifs, scénarios, parades — 1 à 2 pages), une **checklist de mise en production** (variables d'environnement à renseigner, `DEMO_MODE=false`, premier admin, règles de pare-feu/Supabase, webhooks).
- **Suite de tests de sécurité** exécutée en CI (`npm run test:security`) : accès croisé RLS, limitation de débit, en-têtes, absence de secrets dans le bundle, validation des uploads (faux JPEG rejeté, EXIF GPS supprimé), webhooks mal signés, énumération de comptes, expiration de session admin.

---

## J. ORDRE DE RÉALISATION ET CRITÈRES D'ACCEPTATION GLOBAUX

**Ordre :** 1) **I1** (audit des secrets, `.gitignore`, hooks, drapeau `DEMO_MODE`) → 2) **C0** (correction du bug de frais après changement de formule, car il fausse l'argent affiché) → 3) **I2/I3** → 4) **C** (abonnements, droits, commissions, mode d'ajout dans « Déclarer ») → 5) **D** (logo) → 6) **F + A** (multi-photos, pipeline d'images, vraies photos, seed) → 7) **H** (Gemini) → 8) **G** (QR code) → 9) **E** (admin) → 10) **B** (profils et réactions) → 11) tests et documentation.

À chaque étape : l'application **compile, tourne, passe les tests**, commit, push (§ 13 bis).

**L'amélioration est terminée quand :**
- aucune carte de lot ne s'affiche sans photo réelle quand elle existe ; on peut ajouter jusqu'à 8 photos et il en faut au moins 1 (client, serveur et API) ;
- changer de formule met à jour **immédiatement** les modes d'ajout dans « Déclarer », les commissions et les droits, sans passer par l'accueil, et les transactions en cours conservent leurs taux ;
- le logo officiel apparaît partout (site, e-mails, PDF, favicon, PWA, partage) ;
- l'admin peut se déconnecter, quitter l'administration et choisir son thème ;
- les profils sont cliquables depuis les conversations et les réactions emoji fonctionnent en temps réel ;
- un QR code sur l'accueil public permet d'ouvrir le site depuis un iPhone sans taper l'adresse (simple lien, sans jeton) ;
- l'analyse Gemini remplit les champs avec confiance et zones détectées, avec repli manuel, limites d'usage et clé jamais exposée ;
- le **bug C0** est corrigé et couvert par un test (commission vendeur à 0 % après passage à Volume, frais de service acheteur à 6 % conservé et expliqué) ;
- **le dépôt ne contient aucun secret, l'historique a été audité, le drapeau `DEMO_MODE` existe (activé pour l'instant, les comptes de démo restent affichés) avec sa procédure de désactivation documentée pour la future mise en production, et la suite de tests de sécurité passe.**

**Livrables :** code, migrations, tests (unitaires, e2e, sécurité, accessibilité, visuels), `DECISIONS.md`, `LIMITES.md`, `SECURITY.md`, `docs/AUDIT-SECRETS.md`, `docs/MODELE-DE-MENACES.md`, README mis à jour (variables d'environnement, activation du secret scanning, mise en production), `ETAT.md` à jour avant chaque push.

**Commence par le chantier I1, puis suis l'ordre du § J sans me demander de confirmation, et sauvegarde sur Git selon le § 13 bis du maxi prompt.**
