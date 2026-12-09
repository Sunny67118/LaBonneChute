# COMPLÉMENT DE PROMPT — Refonte UI/UX + motion design + espace unique Vendre/Acheter

> À donner à l'agent **en plus** du maxi prompt initial (qui reste la référence fonctionnelle). Ce complément **ne change ni le métier, ni les règles de paiement, de documents, de sécurité ou de données** : il change **l'interface, l'expérience et la navigation**.
> Application existante : https://la-bonne-chute.vercel.app (point d'entrée connecté actuel : `/tableau-de-bord`).

---

## 0. MISSION

Refondre l'interface de La Bonne Chute pour qu'elle soit **moderne, très visuelle, fluide et mémorable**, avec un vrai **motion design**, et **fusionner les espaces vendeur et acheteur en un seul espace** où l'utilisateur bascule entre **Vendre** et **Acheter**.

Règles de travail :
1. **Étape 0 obligatoire : audit.** Avant toute modification, parcours le code existant, liste toutes les routes, layouts et composants (publics, vendeur, acheteur, admin) dans `docs/AUDIT-UI.md`, avec ce qui est conservé, fusionné, réécrit ou supprimé.
2. **Aucune régression fonctionnelle.** Toutes les fonctionnalités actuelles restent disponibles. Les tests existants (unitaires et e2e) continuent de passer ; adapte les sélecteurs e2e si l'interface change.
3. **Travail sur une branche** `feat/ui-refonte`, commits fréquents, et **sauvegarde Git selon le § 13 bis du maxi prompt** (push obligatoire à 80 % d'utilisation, `ETAT.md` à jour).
4. **Tu décides quand une info manque** (note-le dans `DECISIONS.md`) ; tu ne me poses pas de questions bloquantes.
5. Interface **100 % en français**. Code et identifiants en anglais.
6. **Zéro emoji comme icône** dans l'interface : utilise une bibliothèque d'icônes cohérente (Lucide) ou des icônes SVG sur mesure.

---

## 1. POINT DE DÉPART (ce qui existe aujourd'hui et ce qu'on veut dépasser)

Constat sur le site actuel :
- Thème sombre uniforme (fond ≈ `#121518`, texte ≈ `#E8EAED`), CTA orange, bouton de filtre vert, typographie système, cartes plates et peu différenciées.
- Icônes en **emoji** (📷 🤝 📄) sur l'accueil ; accueil surtout textuel, très peu d'éléments visuels ; aucune animation.
- Catalogue : les cartes de lots n'ont **pas de vraie photo** (juste une pastille de matière sur fond gris) ; peu de hiérarchie visuelle ; la carte est reléguée dans un onglet séparé.
- Parcours de connexion/inscription fonctionnels mais sobres ; comptes de démo affichés sur la page de connexion.
- Navigation publique : Catalogue · Comment ça marche · Tarifs · Connexion · Inscription gratuite.

Ce qu'on garde : la **personnalité industrielle sobre**, le **thème sombre comme ambiance principale**, l'**orange d'action**, le ton direct (« Vos chutes valent plus. »), la clarté des chiffres.
Ce qu'on ajoute : de la **profondeur**, de la **matière**, du **mouvement avec du sens**, de vraies **images**, une **hiérarchie** forte et une **navigation unifiée**.

---

## 2. DÉCISION N°1 — UN SEUL ESPACE AVEC BASCULE « VENDRE / ACHETER »

### 2.1 Pourquoi (à respecter dans la conception)
- Le modèle de données le permet déjà : une organisation a `can_sell` et `can_buy`. **Une même usine vend une matière et en achète une autre** (c'est un levier d'amorçage du marché).
- Deux espaces dupliquent la navigation, les paramètres, les notifications, les messages, les documents et l'impact.
- Un seul espace favorise la découverte de l'autre côté du marché (une usine qui vend découvre qu'elle peut acheter moins cher, et inversement).

### 2.2 Principe
- **Un seul espace connecté** sous `/app` (l'ancien `/tableau-de-bord` redirige vers `/app`).
- Un **sélecteur de mode central, toujours visible** dans l'en-tête : **« Vendre | Acheter »** (contrôle segmenté animé).
- Le mode change : le **contenu du tableau de bord, la navigation latérale, l'action principale (CTA) et l'accent visuel**. Le reste (compte, organisation, messages, notifications, documents, impact, abonnement, aide) est **commun**.
- Le mode est **mémorisé** (par utilisateur, côté base : `profiles.last_mode`) et **reflété dans l'URL** : `/app/vendre/...` et `/app/acheter/...`. Les routes communes sont `/app/messages`, `/app/documents`, `/app/impact`, `/app/compte`, `/app/abonnement`, `/app/notifications`.
- **Une organisation qui ne peut que vendre ou que acheter** : le sélecteur est remplacé par un discret bouton « + Activer la vente » ou « + Activer l'achat » (activation en un clic, avec explication courte), jamais un sélecteur désactivé.
- **Une organisation qui peut les deux** : sélecteur complet, plus un bloc **« Vue d'ensemble »** sur l'accueil `/app` qui résume les deux côtés (voir § 5.4).
- **L'admin reste séparé** (`/admin`), car le public et les outils sont différents.

### 2.3 Navigation par mode (desktop : barre latérale ; mobile : barre d'onglets en bas)

**Mode Vendre** — accent orange
1. Accueil vendeur (tableau de bord)
2. **Déclarer des chutes** (action principale, bouton mis en avant)
3. Mes lots (brouillons, publiés, vendus, expirés)
4. Ventes et paiements (transactions, enlèvements, litiges)
5. Imports et API (Excel/CSV, clés, webhooks) — visible selon la formule

**Mode Acheter** — accent vert (ou teal)
1. Accueil acheteur (tableau de bord)
2. **Trouver de la matière** (catalogue liste/carte, action principale)
3. Mes alertes
4. Mes achats (transactions, retraits, livraisons, réceptions, litiges)
5. Favoris

**Commun (toujours en bas de la barre latérale ou dans le menu profil)** : Messages · Documents et registre · Impact RSE · Abonnement · Compte et organisation · Aide.

Mobile : barre d'onglets en bas avec 4 entrées contextuelles au mode + un **bouton central « + »** (« Déclarer » en mode Vendre, « Chercher » en mode Acheter). Le sélecteur de mode reste dans l'en-tête.

### 2.4 Règles métier à préserver
- Aucune modification des **RLS, des rôles et des droits** : le mode est une **préférence d'interface**, pas un droit. Les droits restent portés par `can_sell` / `can_buy`, la formule d'abonnement et la vérification de l'organisation.
- Une organisation **ne peut pas acheter ses propres lots** (le bouton d'achat est remplacé par « C'est votre lot » et le lot est exclu des alertes de l'organisation).
- **Stripe Connect (vendeur)** n'est demandé qu'au moment où l'organisation active la vente et veut être payée (pas à l'inscription d'un pur acheteur). Un bandeau animé « Activez vos paiements pour être payé » guide l'onboarding.
- Les **abonnements** (Essentiel / Volume / Connecté) n'influencent que le mode Vendre. Le mode Acheter affiche seulement les frais de service de 6 %.
- **Redirections** : les anciennes routes vendeur/acheteur redirigent (301/308) vers les nouvelles, sans casser les liens des e-mails et notifications déjà envoyés.
- **Inscription** : l'étape « Vous souhaitez… » devient un choix à trois cartes visuelles : **Vendre** · **Acheter** · **Les deux**. Le choix initialise `can_sell` / `can_buy` et `last_mode` ; il reste modifiable plus tard.
- **Comptes de démo** : `vendeur@demo`, `acheteur@demo` restent, mais on ajoute un compte **`mixte@demo`** (vend de l'acier, achète du bois) pour démontrer la bascule.

### 2.5 Animation de la bascule (moment signature)
Au clic sur Vendre ↔ Acheter :
- la pastille du sélecteur **glisse** d'un côté à l'autre (ressort doux) ;
- l'**accent de couleur** de l'interface passe progressivement de l'orange au vert (transition de variables CSS ≈ 350 ms) ;
- le contenu principal fait un **fondu croisé + léger glissement horizontal** dans le sens de la bascule ;
- la barre latérale **réorganise ses entrées** avec un décalage en cascade (stagger 40 ms) ;
- l'action principale (CTA) **change de forme et de libellé** avec une transition fluide.
Durée totale ≤ 600 ms, **jamais bloquante** (l'utilisateur peut cliquer pendant l'animation). Avec « réduire les animations » activé : simple fondu de 120 ms.

---

## 3. DÉCISION N°2 — DIRECTION ARTISTIQUE

### 3.1 Concept : « Atelier de précision »
Une interface qui évoque l'**industrie propre et moderne** : traits fins de plan technique (blueprint), métal brossé, grain subtil, lumière rasante, nombres nets. Sérieux et rassurant pour un chef d'atelier, mais **désirable** et contemporain. Ni « logiciel de compta », ni « startup pastel ».

Mots-clés : précis · tangible · local · circulaire · clair · énergique.

### 3.2 Couleurs (à implémenter en variables CSS / tokens Tailwind, mode sombre par défaut + mode clair complet)
- **Fond** : `bg-0` ≈ `#0E1114` (page), `bg-1` ≈ `#121518` (existant), `bg-2` ≈ `#1A1F24` (cartes), `bg-3` ≈ `#232A31` (survol/élevé). Lignes `line` ≈ `#2C343C`.
- **Texte** : principal ≈ `#E8EAED`, secondaire ≈ `#9AA4AE`, discret ≈ `#6B7681`.
- **Accent Vendre (action)** : **reprendre l'orange actuel du site** (variable `--accent-sell`) + déclinaisons (hover, subtil 12 %, glow 24 %).
- **Accent Acheter** : **vert circulaire** ≈ `#3DDC97` (variable `--accent-buy`) + déclinaisons.
- **Sémantique** : succès/gain/impact = vert ; alerte = ambre ; erreur = rouge doux ; info = bleu acier. Le **vert est réservé** à l'idée de gain et d'impact positif, pour garder son sens.
- **Couleur par matière** (pastille, bordure fine de carte, courbes) : acier = gris-bleu, aluminium = argent clair, inox = gris froid, cuivre/laiton = cuivré, bois = ambre, plastique = cyan, autre = neutre. Tableau de correspondance dans `design-tokens`.
- Mode clair : fond `#F6F7F8`, cartes blanches, mêmes accents ajustés pour un contraste **AA**. Sélecteur de thème (Système / Sombre / Clair) dans le profil.
- **Ne jamais** transmettre une information par la couleur seule (ajouter icône ou libellé).

### 3.3 Typographie
- Titres / affichage : une police à caractère, géométrique et technique (au choix : **Space Grotesk**, **Sora** ou **Bricolage Grotesque**), poids 600–700, interlettrage légèrement resserré.
- Interface et texte : **Inter** (ou Geist), poids 400–600.
- **Chiffres** (prix, tonnes, €/t, KPI) : chiffres **tabulaires** (`font-variant-numeric: tabular-nums`) pour que les montants s'alignent et que les compteurs animés ne « sautent » pas.
- Échelle typographique fluide (`clamp`) : titre hero jusqu'à ≈ 72 px desktop, 40 px mobile ; corps 16 px minimum.
- Polices auto-hébergées (`next/font`), sans décalage de mise en page.

### 3.4 Forme, matière, profondeur
- Rayons : 8 / 12 / 20 px ; cartes principales 16–20 px.
- Bordures fines 1 px `line`, **dégradé de bord subtil** au survol (effet « métal »).
- Ombres douces et colorées (jamais noires pures), **verre dépoli** léger (flou d'arrière-plan) sur en-tête, menus, modales et barre mobile.
- Texture : **grain/bruit très léger** (2–4 % d'opacité) sur les grands aplats ; **grille de plan technique** en filigrane dans les sections héro et les états vides.
- Séparateurs en traits fins, cotations (flèches de cote) comme motif décoratif récurrent autour des chiffres clés (clin d'œil plan d'atelier).

### 3.5 Imagerie et illustrations
- **Vraies photos de lots** dans les cartes et fiches (celles prises par les vendeurs). Quand la photo manque : **illustration générée en SVG par matière et par forme** (profilé en I, tôle, tube, barre, palette, copeaux, granulés…), en traits fins + aplat de la couleur de matière — **jamais** un simple rectangle gris avec un nom.
- Données de démo : générer ces illustrations SVG pour tous les lots du seed, avec de légères variations (longueur, empilement) pour éviter la répétition.
- Illustrations de l'accueil : **isométrie légère** (benne de chutes → photo → étiquette de prix → voisin → certificat), cohérentes avec le logo. **Aucune image protégée ni photo libre de droits non vérifiée** ; tout est créé en SVG/CSS ou issu des fichiers de marque fournis.
- Logo et bannières : utiliser les fichiers de `/public/brand/` ; version claire/sombre selon le thème.

### 3.6 Composants à (re)créer dans un design system documenté (`/design` ou Storybook)
Boutons (principal, secondaire, fantôme, danger, état chargement), champs et sélecteurs, **sélecteur de mode**, cartes de lot (3 tailles), badges (matière, état, « vérifié », statut de transaction), onglets, tableaux denses, **timeline de transaction**, **cartes KPI avec mini-courbe**, graphiques (aires, barres, anneaux), **stepper**, tiroirs et modales, toasts, états vides illustrés, skeletons, tooltips, carte (marqueurs, cercle de rayon, regroupement), zone de dépôt de photo, composant « avant/après » (ferrailleur vs La Bonne Chute).

---

## 4. DÉCISION N°3 — MOTION DESIGN

### 4.1 Principes
1. **Le mouvement explique** : il montre une relation de cause à effet (la photo devient une annonce, le paiement se bloque puis se libère). Pas de mouvement gratuit.
2. **Rapide, doux, jamais bloquant** : l'utilisateur est un chef d'atelier pressé.
3. **Cohérence** : mêmes courbes et durées partout (tokens ci-dessous).
4. **Respect de `prefers-reduced-motion`** : toutes les animations ont une version réduite (fondu simple, pas de parallaxe, pas de compteur animé).
5. **Performance d'abord** : n'animer que `transform` et `opacity` ; 60 images/s sur mobile moyen ; chargement à la demande des bibliothèques lourdes.

### 4.2 Tokens de mouvement (à centraliser dans un fichier unique `motion.ts` + variables CSS)
- Durées : `instant 100 ms` · `fast 180 ms` · `base 280 ms` · `slow 480 ms` · `hero 800–1200 ms`.
- Courbes : `standard cubic-bezier(.2,.0,.0,1)` · `enter cubic-bezier(.0,.0,.2,1)` · `exit cubic-bezier(.4,.0,1,1)` · ressort doux (raideur 260, amortissement 28) pour les éléments « physiques » (sélecteur, tiroirs).
- Décalage en cascade (stagger) : 40–60 ms, 10 éléments maximum par cascade.
- Distances de glissement : 8–16 px (jamais de grands déplacements).

### 4.3 Bibliothèques
- **Motion (ex-Framer Motion)** pour les composants, transitions de mise en page, éléments partagés, gestes.
- **GSAP + ScrollTrigger** uniquement pour la **page d'accueil publique** (récit au défilement), chargé dynamiquement.
- **Lottie ou Rive** pour 2–3 micro-illustrations animées (reconnaissance IA, certificat, succès) — fichiers légers.
- **CSS natif** (transitions, `@starting-style`, animations de défilement) pour tout le reste.
- **View Transitions API** (avec repli) pour les changements de page et la transition carte de lot → fiche lot.
- **Pas de WebGL/3D obligatoire.** Option : un hero 3D léger (React Three Fiber) **derrière un drapeau de fonctionnalité**, désactivé par défaut et sur mobile.

### 4.4 Catalogue des animations (à implémenter)

**Accueil public (récit au défilement, « de la benne au certificat »)**
1. **Hero** : titre qui se révèle mot à mot (masque + montée), sous-titre en fondu, CTA qui apparaissent avec léger ressort. Arrière-plan : grille technique qui se **dessine** (traits qui s'animent) + particules de « chutes » (copeaux, profilés stylisés) qui dérivent lentement et réagissent au curseur (parallaxe subtile).
2. **Défilement épinglé en 5 scènes** (une section qui reste fixe pendant que l'illustration évolue) : ① la benne pleine de chutes à 100 €/t → ② la photo avec **cadre de détection IA** et étiquette de prix qui apparaît → ③ une **carte** avec cercle de 50 km qui s'étend et un voisin qui s'illumine → ④ **paiement retenu** (cadenas qui se ferme, puis s'ouvre à la réception) → ⑤ **certificat** qui se tamponne. Chaque scène a un texte court synchronisé.
3. **Comparateur animé** « Au ferrailleur vs avec La Bonne Chute » : deux barres qui **se remplissent** à l'entrée dans l'écran, valeurs en **compteur** (tabulaire), écart « +3 440 à 7 480 €/an » mis en valeur par un trait de cote animé.
4. **Simulateur « Combien pouvez-vous gagner ? »** : les barres et chiffres **réagissent en direct** aux curseurs (ressort court), avec un petit rebond sur le gain.
5. **Les 3 étapes** (photo / voisin / zéro paperasse) : icônes SVG à **tracé animé** (stroke-dashoffset), cartes qui se soulèvent au survol avec bord lumineux.
6. **Chiffres clés** (tonnes réutilisées, CO₂ évité, usines actives) : compteurs qui montent à la première apparition, une seule fois.
7. **Sections « Ce que nous ne sommes pas » / « Pour qui ? »** : cartes qui se révèlent en cascade ; pas de mouvement superflu.

**Navigation et système**
- **Transitions de page** : fondu + léger glissement (≈ 200 ms) ; **transition d'élément partagé** entre une carte de lot (catalogue) et sa fiche (la photo « grandit »).
- **Sélecteur Vendre/Acheter** : voir § 2.5.
- **Listes** : apparition en cascade au chargement, **réorganisation fluide** quand on filtre ou trie (animation de mise en page), suppression avec repli en douceur.
- **Skeletons** à reflet pour tout chargement > 200 ms ; **jamais d'écran blanc**.
- **Boutons** : légère compression au clic, état chargement avec indicateur intégré (le libellé ne saute pas) ; **bouton de succès** qui se transforme en coche.
- **Toasts** : entrée par le bas, barre de temps, empilement fluide.
- **Champs** : étiquette flottante, **validation animée** (coche qui se dessine, secousse très légère en erreur).
- **Tiroirs / modales** : ressort doux, fond flouté qui apparaît progressivement ; focus géré.

**Déclarer des chutes (parcours signature, mobile d'abord)**
1. Zone de dépôt/photo avec **pulsation** discrète ; à la prise de vue, la photo **se fige** avec un flash léger.
2. **Phase d'analyse IA** : un faisceau lumineux **balaye** la photo, des **cadres de détection** apparaissent sur les pièces reconnues, puis l'étiquette « Acier — profilé S235 » s'affiche.
3. Les champs (matière, forme, état, poids estimé, prix suggéré) **se pré-remplissent un à un** (apparition avec léger effet de saisie), chacun avec un petit indicateur de confiance ; un champ à faible confiance **clignote doucement** en ambre pour inviter à corriger.
4. **Comparateur en direct** : en ajustant le prix, les barres « ferrailleur / La Bonne Chute » et le **gain net** se mettent à jour avec fluidité ; le curseur de prix a un **aimant** sur les bornes 40 % et 60 %.
5. Publication : la carte du lot **s'envole** vers « Mes lots » et un toast confirme ; sur mobile, retour d'effet tactile (vibration légère si disponible).

**Catalogue et carte**
- Cartes de lot : survol = légère élévation, **zoom doux de la photo**, apparition d'une ligne d'infos (distance, vendeur vérifié, note).
- **Vue carte intégrée** (volet latéral ou bascule fluide liste/carte, plus un onglet séparé) : marqueurs qui **tombent** en cascade, **pulsation** sur les nouveaux lots, **cercle de rayon** qui s'anime quand on change la distance (10/25/50/100 km), clic sur un marqueur = carte de lot qui **glisse** en bas ; tracé animé de la **ligne vendeur → acheteur** sur la fiche lot.
- Filtres : puces animées, compteur de résultats qui s'actualise en douceur.

**Transactions, paiement, documents, impact**
- **Timeline de transaction** horizontale/verticale : l'étape en cours **pulse**, la suivante se **remplit** en ligne continue au passage de statut (Payé → À retirer → Réceptionné → Clôturé).
- **Paiement retenu** : icône cadenas qui se ferme ; à la libération, il **s'ouvre** et le montant « remonte » vers le vendeur (compteur + flèche), effet sobre.
- **Documents générés** : apparition en pile avec léger décalage, **coche animée** par document ; téléchargement avec progression.
- **Certificat d'impact** : mise en page qui se révèle, **tampon** qui s'applique, compteurs de tonnes et de CO₂ ; **graphique d'impact cumulé** qui se trace.
- **Fin de vente réussie** : micro-célébration **sobre** (anneau qui se complète + chiffre du gain) — pas de confettis envahissants.

**Tableaux de bord**
- KPI : compteurs animés à la première apparition seulement, mini-courbes qui se **tracent**.
- Graphiques : tracé progressif, **info-bulles** nettes, survol qui met en avant une série.
- **Notifications** : pastille qui pulse une fois, liste qui glisse.

### 4.5 Budget de performance et garde-fous
- Poids JS de la page d'accueil < **250 Ko** compressés hors chargement différé ; GSAP, Lottie/Rive et carte chargés **à la demande**.
- **LCP < 2,5 s**, **CLS < 0,1**, **INP < 200 ms** sur mobile 4G moyen ; Lighthouse performance ≥ 85 sur l'accueil, ≥ 90 sur le tableau de bord.
- Aucune animation ne peut **retarder une action critique** (publier, payer, confirmer).
- Animations en boucle limitées et **mises en pause** hors écran et onglet inactif.
- Test automatique : exécution des parcours avec `prefers-reduced-motion: reduce` sans erreur ni contenu manquant.

---

## 5. SPÉCIFICATION ÉCRAN PAR ÉCRAN

### 5.1 Accueil public `/`
- **En-tête verre dépoli** fixé : logo · Catalogue · Comment ça marche · Tarifs · Connexion · **Inscription gratuite** (bouton orange). Se rétracte au défilement vers le bas, réapparaît vers le haut.
- **Hero** plein écran : surtitre « Bourse locale des chutes — Alsace », titre « Vos chutes valent plus. », sous-titre, deux CTA (« Inscription gratuite », « Voir les lots disponibles »), **aperçu vivant** à droite : une carte de lot réelle du catalogue qui se met à jour (rotation de 3 lots) avec son prix et sa distance.
- Bandeau de chiffres (compteurs) : tonnes réutilisées · CO₂ évité · usines actives · lots en ligne (valeurs réelles de la base ; si trop faibles, afficher les valeurs de démonstration étiquetées « démo »).
- Récit épinglé en 5 scènes (§ 4.4), puis comparateur, simulateur, formules (cartes Essentiel/Volume/Connecté résumées), « Ce que La Bonne Chute n'est pas », « Pour qui ? », citation finale, CTA final, pied de page conservant les liens légaux, l'aide, l'API et l'état du service.
- **Choix d'entrée visuel** juste sous le hero : deux grandes cartes **« Je vends mes chutes »** / **« Je cherche de la matière »** qui mènent à l'inscription avec le mode pré-sélectionné.

### 5.2 Catalogue `/catalogue`
- Disposition **liste + carte côte à côte** sur grand écran (bascule animée sur mobile).
- **Barre de filtres collante** (matière en puces avec pastille de couleur, forme, état, prix max, **distance en curseur** 10–100 km, tri). Compteur de résultats vivant. Filtres actifs en puces supprimables.
- **Carte de lot** : grande photo (ou illustration de matière), puce matière, titre, état, poids, **prix total** en gros et **€/t** en petit, **comparatif discret** « −58 % vs neuf », distance, badge « vérifié », note. Bouton cœur (favori). Survol : détails supplémentaires.
- États : chargement (skeleton), aucun résultat (illustration + « Créer une alerte pour cette recherche »), non connecté (distances masquées + invitation à se connecter).
- Visiteur non connecté : peut parcourir, ne voit pas les coordonnées exactes ; l'achat demande la connexion.

### 5.3 Fiche lot `/lots/[id]`
- **Galerie** photos avec zoom et miniatures ; transition d'élément partagé depuis le catalogue.
- Colonne d'achat collante : prix, détail **« prix affiché + 6 % de frais de service = total »**, choix **Enlèvement (gratuit) / Livraison (prix transporteur)**, bouton principal « Acheter », message « Paiement retenu jusqu'à votre réception ».
- Fiche descriptive standard, **carte avec trajet** vendeur → acheteur et distance, **impact estimé** de cet achat (tonnes, CO₂ si facteurs renseignés), profil vendeur (vérifié, note, avis), lots similaires.
- Messagerie : bouton « Poser une question » (coordonnées complètes révélées après paiement seulement).

### 5.4 Tableau de bord `/app` — **mode Vendre** (accent orange)
Mise en page en grille, mobile : colonne unique.
1. **En-tête** : salutation + sélecteur **Vendre | Acheter** + recherche globale + notifications + profil.
2. **Carte « Prochaine action »** (la plus importante, pleine largeur) : une seule chose à faire maintenant (ex. « 3 lots attendent une pesée réelle », « Activez vos paiements », « Un acheteur vient chercher votre palette demain 14 h »), avec bouton direct.
3. **Gros CTA « Déclarer des chutes »** (photo, import, ou API selon la formule), avec raccourci photo sur mobile.
4. **KPI (4 cartes à mini-courbe)** : *Encaissé ce mois* · *Gain vs ferrailleur* (cumul, mis en valeur en vert) · *Lots en ligne* · *Tonnes réutilisées*.
5. **Pipeline de lots** (vue colonnes animée type kanban en lecture) : Brouillon → Publié → Réservé/Payé → À retirer → Réceptionné ; glisser n'est pas requis, les cartes se déplacent quand le statut change.
6. **Activité récente** (fil chronologique animé) : lot vu par N acheteurs, alerte déclenchée, paiement reçu, avis laissé.
7. **Mini-carte** de la zone avec acheteurs actifs à proximité (« 12 acheteurs à moins de 50 km cherchent de l'acier »).
8. **Conseil du jour** contextuel (ex. « Ce lot est à 62 % du neuf : baissez-le de 5 % pour vendre plus vite »).
9. **Impact** : bloc compact (tonnes, CO₂ si disponible) avec lien « Obtenir mon certificat ».
10. **Formule et seuil** : si Essentiel, discret message « À partir de 2 650 €/mois de ventes, Volume est plus rentable » avec simulateur.

### 5.5 Tableau de bord `/app` — **mode Acheter** (accent vert)
1. En-tête identique (sélecteur, recherche, notifications).
2. **Carte « Prochaine action »** (ex. « Vous avez 2 nouveaux lots d'acier à 18 km », « Confirmez la réception de votre palette »).
3. **Barre de recherche rapide** de matière (grande, mise en avant) + raccourcis matières fréquentes.
4. **Nouveautés pour vous** : carrousel de lots issus de vos alertes, triés par pertinence et distance.
5. **KPI** : *Économisé vs neuf* · *Achats en cours* · *Alertes actives* · *Tonnes réutilisées*.
6. **Mes achats en cours** avec **timeline** compacte par commande (paiement → enlèvement/livraison → réception).
7. **Mes alertes** (cartes avec matière, rayon, prix cible, bouton pause) + « Nouvelle alerte ».
8. **Carte** des lots proches avec cercle de rayon.
9. **Impact** (matière vierge évitée par vos achats).

### 5.6 Vue d'ensemble (organisation mixte, en tête de `/app`)
Bandeau en deux colonnes « Côté ventes / Côté achats » avec 2 chiffres chacun et un bouton d'accès à chaque mode ; **graphique unique** « argent gagné en vendant vs économisé en achetant » pour illustrer la valeur globale de la plateforme.

### 5.7 Autres écrans (mêmes principes, déclinés)
- **Déclarer un lot** : parcours en 4 étapes courtes (Photo → Vérification IA → Prix → Publier), barre de progression animée, retour possible, enregistrement automatique en brouillon ; versions **Import Excel** (mapping de colonnes visuel, aperçu avec erreurs en couleur) et **API** (clés, exemples de code, journal des appels).
- **Transaction** : en-tête avec statut, **timeline**, informations (matière, poids réel, prix, frais, net vendeur), documents, messagerie du lot, actions contextuelles (confirmer la pesée, confirmer la réception, ouvrir un litige).
- **Documents et registre** : liste filtrable, aperçu PDF intégré, export du registre par période.
- **Impact RSE** : page vitrine personnelle (compteurs, graphique cumulé, bouton « Télécharger le certificat », lien de vérification publique, section méthodologie repliable).
- **Abonnement** : comparateur de formules animé, simulateur de seuil, historique de facturation.
- **Messages** : liste + conversation, regroupés par lot, pièces jointes, masquage des coordonnées avant paiement.
- **Notifications** : centre unifié avec filtres Vendre / Acheter / Système.
- **Connexion / Inscription** : écran scindé (formulaire à gauche, visuel animé à droite) ; inscription en **stepper** : Vous → Entreprise (**SIRET qui pré-remplit avec animation**) → Choix **Vendre / Acheter / Les deux** → Confirmation ; lien magique mis en avant ; comptes de démo regroupés dans un panneau repliable « Environnement de démonstration ».
- **Admin** (`/admin`) : même design system, plus dense et plus sobre (moins de motion), mais mêmes tokens ; garde ses outils (matching assisté, litiges, référentiels, CRM prospects, KPI).

---

## 6. RESPONSIVE, ACCESSIBILITÉ, QUALITÉ

- **Mobile d'abord** (un chef d'atelier à l'atelier, parfois avec des gants et au soleil) : zones tactiles ≥ 44 px, texte ≥ 16 px, **contraste élevé** en extérieur, parcours « Déclarer » utilisable d'une main.
- Points de rupture : 360 / 768 / 1024 / 1440. Barre d'onglets en bas sur mobile ; barre latérale rétractable sur tablette/desktop.
- **Accessibilité WCAG 2.2 AA** : navigation clavier complète, focus visible (anneau net), ordre logique, libellés ARIA, annonces vocales pour les changements de mode et les toasts, **aucune information portée par la couleur seule**, support de `prefers-reduced-motion` et `prefers-contrast`.
- **PWA** installable conservée ; mode hors ligne minimal (page d'état + brouillons).
- **Tests** : captures d'écran de régression visuelle (Playwright) pour les écrans clés dans les 2 thèmes et les 2 modes ; tests e2e du parcours « Déclarer → publier → acheter → payer → recevoir » dans l'interface unifiée ; test de bascule Vendre/Acheter (mode mémorisé, URL, droits respectés) ; test `prefers-reduced-motion` ; audit Lighthouse et axe en CI.

---

## 7. MIGRATION TECHNIQUE (sans casse)

1. Ajouter `profiles.last_mode` (`sell` | `buy`), valeur par défaut déduite de `can_sell`/`can_buy`. Migration SQL versionnée.
2. Créer le **layout unique** `/app` (en-tête, barre latérale contextuelle, barre d'onglets mobile, sélecteur de mode) et migrer les écrans existants dedans.
3. Mettre en place les **redirections** depuis les anciennes routes (y compris celles contenues dans les e-mails/notifications), et adapter les liens générés (e-mails, webhooks, certificats).
4. Créer le **design system** (tokens, composants, motion) avant de refaire les écrans ; documenter dans `/design`.
5. Refaire dans l'ordre : design system → layout `/app` + bascule → tableaux de bord Vendre/Acheter → catalogue + fiche lot (+ carte) → parcours Déclarer → transaction/documents/impact → accueil public avec récit animé → inscription/connexion → admin (retouche légère).
6. À chaque étape : l'application **compile, tourne et passe les tests**, commit, et push selon le § 13 bis.

---

## 8. COMPTES ET DONNÉES DE DÉMO (mise à jour du seed)
- Ajouter `mixte@demo` (organisation qui vend et achète) ; conserver `vendeur@demo`, `acheteur@demo`, `admin@demo`.
- Enrichir le seed pour que **chaque écran ait des données visibles** : lots avec illustrations SVG variées, photos de démonstration générées, achats à tous les statuts, alertes, messages, notifications, certificats, séries chronologiques de KPI (12 mois) pour que les mini-courbes et graphiques aient de la matière. Toujours des entreprises **fictives**.

---

## 9. POINTS À TRANCHER (valeurs par défaut retenues, modifiables dans `DECISIONS.md`)

| Sujet | Choix par défaut |
|---|---|
| Thème | Sombre par défaut + mode clair complet |
| Accent Acheter | Vert circulaire `#3DDC97`, Accent Vendre : orange actuel |
| Polices | Titres Space Grotesk, texte Inter, chiffres tabulaires |
| 3D / WebGL | Désactivé par défaut (option derrière un drapeau) |
| Bibliothèques d'animation | Motion + GSAP (accueil seulement) + Lottie/Rive (2–3 usages) |
| Carte | Leaflet / OpenStreetMap (déjà en place) avec marqueurs personnalisés |
| Sélecteur de mode | Contrôle segmenté dans l'en-tête, mémorisé et reflété dans l'URL |
| Organisation mono-rôle | Pas de sélecteur : bouton « Activer la vente/l'achat » |

---

## 10. CE QU'IL NE FAUT PAS FAIRE

- Ne pas casser les parcours, les règles de paiement, de documents, de confidentialité ou les RLS existants.
- Ne pas dupliquer les composants entre mode Vendre et mode Acheter : **un seul composant, deux configurations**.
- Ne pas utiliser d'emoji comme icônes, ni d'images protégées ou de photos non libres ; tout visuel est créé en SVG/CSS ou issu des fichiers de marque.
- Ne pas animer pour animer : pas de mouvement qui gêne la lecture des prix, ni de boucle infinie envahissante, ni de bloc qui retarde une action.
- Ne pas masquer d'information légale ou de frais derrière une animation.
- Ne pas laisser de texte « lorem ipsum », de bouton sans action ou d'écran vide sans état illustré.

---

## 11. LIVRABLES ATTENDUS
1. Application refondue (branche `feat/ui-refonte`) avec **espace unique `/app`** et bascule Vendre/Acheter.
2. **Design system** documenté (`/design`) : tokens couleurs/typographie/mouvement, composants, règles d'usage.
3. `docs/AUDIT-UI.md` (état initial et plan de migration), `DECISIONS.md` mis à jour, `ETAT.md` à jour avant chaque push.
4. Tests : régression visuelle, e2e (parcours complet + bascule de mode), accessibilité (axe), performance (Lighthouse), `prefers-reduced-motion`.
5. **Guide de démo de 3 minutes** actualisé : accueil animé → inscription « Les deux » → bascule Vendre/Acheter → déclaration par photo avec analyse IA animée → achat → paiement retenu → réception → certificat tamponné.

**Commence par l'étape 0 (audit), puis suis l'ordre du § 7 sans me demander de confirmation, et sauvegarde sur Git selon le § 13 bis du maxi prompt.**
