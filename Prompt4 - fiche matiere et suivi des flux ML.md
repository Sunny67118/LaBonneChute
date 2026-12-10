# COMPLÉMENT DE PROMPT N°3 — Fiche d'identification des matières + Suivi des flux récurrents (machine learning)

> À donner à l'agent **en plus** du maxi prompt, du complément UI/UX (espace unique Vendre/Acheter) et du complément n°2 (abonnements, photos, Gemini, sécurité). Il contient **trois grands chantiers** : **K. Fiche d'identification des matières**, **L. Suivi des flux récurrents avec un modèle de machine learning** et **M. Remettre en vente une annonce déjà publiée**.
> Mode de travail inchangé : audit rapide de l'existant avant de coder, **aucune régression**, tests qui passent, hypothèses dans `DECISIONS.md`, **commits fréquents et push Git selon le § 13 bis du maxi prompt** (push obligatoire à 80 % d'utilisation, `ETAT.md` à jour), branche `feat/fiche-matiere-et-flux`. Les règles de sécurité du complément n°2 (chantier I) s'appliquent à tout ce qui est ajouté ici (validation Zod, RLS, uploads sécurisés, aucun secret dans Git).
> **Ordre : K d'abord (L et M en dépendent), puis M (rapide et très utile), puis L.**

---

# CHANTIER K — FICHE D'IDENTIFICATION DES MATIÈRES

## K0. Objectif

Un acheteur doit pouvoir **savoir précisément ce qu'il achète** — la **spécification**, la **composition** et les **caractéristiques** du bois, du métal ou du plastique — pour décider **s'il pourra l'utiliser derrière** dans sa fabrication. On passe donc d'une annonce « acier — profilé (2 t) » à une **vraie fiche technique structurée**, comparable, filtrable et **figée au moment de l'achat**.

Principes :
1. **Entrées renforcées à la dépose** : des champs **spécifiques par famille de matière**, avec niveaux « obligatoire / recommandé / facultatif ».
2. **Honnêteté sur l'origine de chaque donnée** : une composition issue d'un **certificat matière** n'a pas la même valeur qu'une valeur **déclarée** ou **estimée par l'IA**. Chaque champ sensible porte une **provenance** visible.
3. **Zéro invention** : l'application et l'IA **ne fabriquent jamais** de composition chimique, de propriété mécanique ou de norme. Une valeur inconnue reste « Non renseigné ».
4. **La fiche est une pièce contractuelle** : elle est **versionnée**, **figée dans la transaction** et sert de base en cas de litige de conformité.
5. La plateforme reste réservée aux **déchets/chutes non dangereux** : un contrôle bloque les lots déclarés dangereux (voir K7).

## K1. Moteur de formulaire piloté par des définitions (pas de champs codés en dur)

- Table **`spec_field_definitions`** (modifiable par l'admin) : `family`, `key`, `label_fr`, `help_fr`, `type` (texte, nombre, fourchette min/max, liste fermée, liste avec autocomplétion, booléen, date, pourcentage, fichier), `unit`, `level` (**required | recommended | optional**), `options`, `validation` (bornes, format), `section` (Identification, Composition, Propriétés, Dimensions, Traçabilité, Conformité, Compatibilité), `show_in_card` (affiché sur la carte du lot), `filterable` (utilisable comme filtre du catalogue), `order`.
- Le **formulaire de dépose** et la **fiche lot** sont **générés à partir de ces définitions** : ajouter une matière ou un champ = ajouter des lignes, pas du code. Validation **Zod générée dynamiquement** côté client **et** serveur (la règle « obligatoire » est vérifiée côté serveur et dans l'API/Excel).
- Stockage : colonne **`lots.specs` (JSONB)** pour les valeurs, **plus des colonnes normalisées indexées** pour les critères de filtre fréquents (famille, désignation/nuance, épaisseur, largeur, longueur, humidité, polymère, etc.), mises à jour par un déclencheur. **Provenance** par champ dans **`lots.spec_provenance`**. **Historique** dans `lot_spec_versions`.
- **Unités** : saisie dans des unités usuelles avec **conversion automatique vers le système international** en base (mm, kg, %, °C, MPa…) ; jamais de texte libre pour une grandeur.
- Compatible avec **les trois portes d'entrée** : le formulaire (photo), l'**import Excel/CSV** (modèle de fichier généré **par famille**, colonnes = champs de la famille, aide, listes déroulantes, erreurs ligne par ligne) et l'**API** (`POST /api/v1/lots` accepte `specs`, schéma OpenAPI généré par famille).

## K2. Champs communs à toutes les matières

Identification : famille et sous-famille ; **désignation commerciale** ; **norme ou référence** de la désignation (EN, ISO, ASTM, référence fabricant) ; **procédé d'origine** de la chute (découpe laser, plasma, oxycoupage, cisaillage, poinçonnage, sciage, fraisage, injection, extrusion, usinage…) ; **homogénéité du lot** (monolot homogène / plusieurs références / mélange) ; **nombre de pièces** ; **poids total estimé** et **poids unitaire** (le poids réel fait foi, voir maxi prompt) ; **conditionnement** (palette, big bag, caisse, bac, vrac, botte, rouleau) ; **stockage** (intérieur abrité / extérieur) et **ancienneté du stock** ; **surface/état** (propre, huilé, peint, oxydé, humide, souillé) et nature des **souillures** ; **disponibilité** (ponctuelle ou **récurrente**, lien avec le chantier L : fréquence, volume habituel).
Traçabilité et conformité : **certificat ou rapport disponible** (oui/non + type) ; **numéro de lot / coulée / commande** ; **fiche technique ou FDS** jointe ; **déclaration de non-dangerosité** (obligatoire) ; mention d'**éventuelles substances réglementées** (REACH, RoHS, plomb, chrome VI, formaldéhyde…) quand pertinent ; **conditions d'enlèvement** (quai, chariot élévateur, pont roulant, hauteur, poids maximum manutentionnable).
Utilisation : **usages pour lesquels la matière convient / est déconseillée** (liste guidée + commentaire court) — **à la responsabilité du vendeur**.

## K3. Champs par famille (obligatoire = O, recommandé = R, facultatif = F)

> Les listes de valeurs ci-dessous sont des **amorces** : l'agent les complète à partir de **sources normatives vérifiables** (normes EN/ISO, fiches fabricants), les marque **« À VALIDER »** dans l'admin, et **ne remplit jamais une valeur dont il n'est pas sûr**.

### Acier et alliages ferreux (acier de construction, inox, galvanisé, acier allié, fonte)
- Famille précise (**O**) : acier de construction non allié / acier allié / acier inoxydable / acier galvanisé ou revêtu / acier à outils / fonte.
- **Désignation/nuance normalisée (O)** avec autocomplétion et référentiel (ex. nuances de construction, de tôles minces, d'inoxydables), **norme** associée (R), **numéro matière** si applicable (F).
- **Composition chimique (R pour l'acier, O pour l'inox)** : éléments principaux (C, Mn, Si, P, S, Cr, Ni, Mo, Cu, N…) en **% massique**, saisie en fourchette ou valeur, **avec la source** : *certificat matière / analyse spectrométrique ou XRF / valeur normative typique / déclarée / inconnue*. Option « **Utiliser la composition normative de la nuance** » : l'app préremplit **les plages de la norme depuis le référentiel**, marquées « **valeur normative, non mesurée sur ce lot** ».
- **Propriétés mécaniques (R)** : limite d'élasticité, résistance à la traction, allongement, dureté, résilience (si connue), **source** de la valeur.
- **État de livraison** (R) : laminé à chaud / à froid / recuit / normalisé / trempé-revenu / écroui…
- **Forme et dimensions (O)** : tôle, plaque, barre, rond, plat, profilé (type : IPE, HEA/HEB, UPN, cornière, tube carré/rectangulaire/rond…), **épaisseur**, **largeur**, **longueur** (min/max pour des chutes variables), diamètre, section, **tolérances** (F), **planéité** (F).
- **Surface** (R) : brut, **calaminé**, décapé, huilé, **galvanisé** (épaisseur de zinc si connue), prélaqué/peint (type), **degré de rouille** (aucun / léger / marqué), film protecteur (inox) ; **finition inox** (2B, BA, brossé, poli) ; **magnétique** (oui/non).
- **Procédé de coupe** (R) : laser, plasma, oxycoupage, cisaille, scie, poinçon (la **zone affectée thermiquement** et les bords durcis comptent pour l'usinage et le soudage) ; **soudabilité déclarée** (F).
- **Traçabilité** : certificat de type 3.1 selon EN 10204 disponible (oui/non, document joint), numéro de coulée (F).

### Aluminium et alliages légers
- **Alliage normalisé (O)** (désignation à 4 chiffres, ex. séries 1000, 5000, 6000, 7000), **état métallurgique (O)** (ex. F, O, H…, T4, T5, T6…), **norme** (R).
- **Composition** (R) : Mg, Si, Cu, Mn, Zn, Fe, Cr, Ti… avec **source** comme ci-dessus ; option plages normatives du référentiel (marquées « non mesurée »).
- **Procédé** (R) : extrudé (**référence de matrice/profilé** si connue), laminé, filé, moulé, usiné.
- **Forme et dimensions (O)** : profilé (référence/plan), tôle, barre, tube ; épaisseur, largeur, longueur, section ; **traitement de surface** (brut, **anodisé** : classe/épaisseur, **laqué** : RAL/épaisseur, film).
- **Traçabilité** : certificat, numéro de lot de presse (F).

### Cuivre, laiton, bronze et autres non-ferreux
- **Désignation normalisée (O)** (ex. cuivre pur, laiton, bronze, zinc, titane…), **composition principale** (R) avec source, **forme/dimensions (O)**, état de surface (R), pureté ou teneur (R), certificat (R).

### Bois et dérivés
- **Type (O)** : bois **massif**, **lamellé-collé**, **contreplaqué**, **panneau de particules**, **MDF**, **OSB**, **panneau alvéolé/stratifié**, **palette**, **chutes de sciage/copeaux/sciure**.
- **Essence (O pour le massif)** : nom courant (hêtre, chêne, épicéa, pin, douglas, frêne…), **nom botanique** (F), **provenance et certification de gestion durable** (FSC/PEFC, R).
- **Humidité (O pour le massif, R pour les dérivés)** : **taux d'humidité en %** et **mode de séchage** (vert, séché à l'air, séché en séchoir), date de la mesure (F).
- **Qualité/classement (R)** : aspect (nœuds, fentes, aubier, gauchissement), classement de résistance si connu (ex. classes de résistance de structure), **densité** (F).
- **Traitement/finition (O)** : non traité / traité (préciser : autoclave classe d'emploi, traitement thermique, ignifugé) / peint / verni / lasuré / **mélaminé ou plaqué** ; **colle/liant** pour les dérivés et **classe d'émission de formaldéhyde** (R) ; **marquage et traitement phytosanitaire** pour palettes (marque de traitement thermique, norme palette, R).
- **Dimensions (O)** : longueur, largeur, **épaisseur** (ou section), tolérances (F), **présence de pièces métalliques** (clous, agrafes, ferrures : oui/non — important pour l'usinage), contamination (huile, peinture au plomb si ancien…).

### Plastiques et élastomères
- **Polymère (O)** : PP, PE-HD, PE-LD/LLD, PVC, PET, PS, ABS, PA 6/66, PC, PMMA, POM, PTFE, TPU, caoutchouc, composites… **avec grade/référence fabricant (R)** quand connu.
- **Indice de fluidité / MFI-MFR (R)** et conditions de mesure ; **densité** (F) ; **température de mise en œuvre** si fournie (F).
- **Charges et additifs (R)** : fibre de verre/carbone (**%**), talc/minéral (**%**), ignifugeant, stabilisants, colorants ; **résistance au feu** (ex. classe UL94, F).
- **Origine de la matière (O)** : **vierge / régénérée / recyclée** et **taux de matière recyclée** (R) ; **mélange de polymères** (oui/non, lesquels).
- **Couleur (O)** : naturel, noir, couleur (RAL/Pantone si connu, F).
- **Forme (O)** : **granulés**, plaques, profilés, films, tubes, **pièces injectées rebutées**, **carottes/canaux d'alimentation**, **broyé** (granulométrie, F), blocs, mousses.
- **Propreté et séchage (O)** : propre / légèrement souillé / souillé, **humidité** (F), nécessité de **séchage avant transformation** (F), **contact alimentaire / médical** (oui/non, justificatif joint).
- **Traçabilité** : numéro de lot fournisseur (F), **fiche technique et FDS** (R), certificat de conformité (F).

### Surstocks (matière ou produit neuf non utilisé)
- **Référence fabricant (O)**, **marque (R)**, **état de l'emballage d'origine (O)**, **date de fabrication/péremption (R si applicable)**, **quantité par conditionnement**, **certificat de conformité (R)**, raison du surstock (F).

### Autre
- Description structurée minimale : matière dominante, forme, dimensions principales, état ; la fiche affiche « **Fiche incomplète — informations limitées** » et le **score de complétude** reste bas.

## K4. Provenance, fiabilité et score de complétude

- Chaque champ « sensible » (composition, propriétés mécaniques, humidité, nuance) porte une **provenance** : **Certificat joint** (confiance haute) · **Analyse (labo/XRF/spectro)** (haute) · **Marquage visible sur la pièce** (moyenne) · **Déclaré par le vendeur** (moyenne) · **Estimé par l'IA** (faible, **toujours « à confirmer »**) · **Inconnu**. Pictogrammes et infobulles clairs ; **aucune couleur seule**.
- **Score de complétude de la fiche (0–100 %)** calculé par famille : pondération par `level` (obligatoire > recommandé > facultatif) et par **qualité de la provenance** (certificat > déclaré > estimé). **Niveaux d'étiquette** : *Fiche de base* · *Fiche complète* · *Fiche certifiée* (certificat matière joint et cohérent). Le score est **affiché au vendeur en direct** pendant la saisie (jauge animée) avec la liste des champs qui feraient progresser le score le plus.
- Le score **influence la visibilité** (tri par défaut du catalogue, mise en avant, alertes acheteur) et la **confiance** (badge sur la carte), **sans jamais bloquer** la publication au-delà des champs obligatoires.
- **Cohérence automatique (garde-fous)** : alertes non bloquantes quand les données se contredisent (ex. nuance déclarée incohérente avec la composition saisie, taux d'humidité hors plage plausible, poids estimé incompatible avec volume × densité, état « laqué » avec famille « inox brossé »). Les plages plausibles viennent d'un **référentiel éditable**.

## K5. Documents joints

- Ajout de **documents** au lot : certificat matière (type 3.1 selon EN 10204), rapport d'analyse, fiche technique, FDS, certificat de conformité, photos de **marquage** des pièces.
- **Sécurité des uploads (chantier I2)** : PDF/images uniquement, **types vérifiés par le contenu**, taille limitée, analyse antivirus si disponible, stockage **privé** avec **URL signées courtes**, jamais de contenu actif ; **suppression des métadonnées** des images.
- Le fichier est lié à un **champ de la fiche** (« ce certificat justifie la composition et les propriétés mécaniques ») ; l'acheteur voit « Certificat joint » et télécharge **après avoir cliqué**, selon les règles de visibilité du lot.
- **Extraction assistée (Gemini)** : sur une photo de certificat ou de marquage, l'IA peut **proposer** nuance, numéro de coulée, composition et propriétés, **toujours marquées « estimé par l'IA — à confirmer »** (provenance « IA ») jusqu'à validation humaine ; **jamais d'enregistrement automatique en « Certificat joint »**. Réutiliser l'architecture du complément n°2 (chantier H : fournisseur abstrait, sortie JSON validée par schéma, repli manuel, limites d'usage, clé jamais exposée).

## K6. Expérience de dépose renforcée (UX, en cohérence avec le complément UI/UX)

- Parcours **« Déclarer des chutes »** (mode Photo) en étapes : **1. Photos** (1 à 8, 1 obligatoire) → **2. Matière** (l'IA propose la famille ; l'utilisateur confirme) → **3. Fiche technique** (champs de la famille, **organisés en sections repliables**, obligatoires en haut, champs « recommandés » ensuite, bouton « Compléter plus tard » pour sauvegarder en **brouillon**) → **4. Prix et quantité** → **5. Aperçu de la fiche telle que l'acheteur la verra** → **6. Publier**.
- **Pré-remplissage intelligent** : à partir des photos (Gemini), du **dernier lot du même vendeur** (« Réutiliser la fiche du dernier lot d'acier S235 »), d'un **modèle de fiche enregistré** (« Mes matières habituelles ») et du référentiel (nuance → norme, composition normative, propriétés typiques marquées « non mesurées »).
- **Fiches modèles** : le vendeur crée des **profils de matière récurrents** (nuance, dimensions habituelles, traitements, documents types) pour déclarer un nouveau lot en **deux clics** ; ces profils servent aussi de base aux **flux récurrents** du chantier L.
- Saisie guidée : listes avec **autocomplétion**, **infobulles pédagogiques en français simple** (ex. « Taux d'humidité : mesuré avec un humidimètre, en % de la masse sèche »), exemples concrets, **validation en direct**, champs numériques avec **unité visible** et clavier numérique sur mobile.
- **Progression et complétude** visibles (jauge), jamais de blocage inutile ; **mode atelier mobile** : tous les champs utilisables d'une main.
- Excel/API : mêmes règles et messages d'erreur ; **modèle Excel par famille**.

## K7. Garde-fou « déchet dangereux » et responsabilité

- Case **obligatoire** : « Je déclare que ce lot **ne contient pas de déchet dangereux** » + questions simples selon la famille (huiles/solvants en quantité, plomb, amiante, produits chimiques, PCB, déchets souillés par des substances dangereuses…). **Une réponse positive bloque la publication** avec un message expliquant que la plateforme est **réservée aux lots non dangereux** et renvoie vers la filière adaptée. **Ne donne aucun avis juridique** ; renvoie vers l'**avertissement déchet / sous-produit** existant.
- **Responsabilité** : les CGU/CGV précisent que le **vendeur est responsable de l'exactitude** de la fiche ; l'acheteur peut **ouvrir un litige de conformité** si la matière reçue **diffère de la fiche** (le litige compare **la fiche figée à l'achat** aux constats, photos et mesures de l'acheteur).

## K8. Côté acheteur : lire, filtrer, comparer, vérifier

1. **Fiche lot** en **onglets** : *Identification* · *Composition* · *Propriétés* · *Dimensions et état* · *Traçabilité et documents* · *Conformité* · *Compatibilité*. Chaque donnée affiche sa **provenance** (icône + infobulle), le **score de complétude** et l'**étiquette** (Fiche de base / complète / certifiée). Les valeurs normatives non mesurées sont **explicitement signalées**.
2. **Fiche technique PDF** générée automatiquement (logo, QR de vérification, version, date) téléchargeable avant achat ; **versionnée** (`lot_spec_versions`) ; si le vendeur modifie une donnée importante après publication, les acheteurs qui ont mis le lot en **favori ou alerte** sont notifiés.
3. **Filtres avancés du catalogue (facettes dynamiques selon la famille choisie)** : nuance/alliage, éléments de composition (plages), épaisseur/largeur/longueur (curseurs de plage), état de livraison, traitement de surface, humidité, essence, type de panneau, polymère, charge (%), taux de recyclé, couleur, certificat joint (oui), score de complétude minimum, distance, prix. Recherche **textuelle tolérante** (ex. « S235 », « 6060 T5 », « PP naturel »).
4. **Comparateur** : sélectionner 2 à 4 lots et les voir **côte à côte** sur les champs de la famille, différences mises en évidence.
5. **Cahier des charges acheteur** (`buyer_requirements`) : l'acheteur décrit **son besoin** (famille, nuances acceptées, plages dimensionnelles, exclusions comme « galvanisé exclu », humidité max, certificat obligatoire, quantité et fréquence), puis l'application calcule pour chaque lot un **diagnostic de compatibilité** : **Conforme / À vérifier / Non conforme**, avec **la liste des critères** et la raison (« épaisseur 6 mm < 8 mm demandés »). Ce même diagnostic alimente les **alertes**, le **tri « Pour vous »** et le chantier L.
6. **Questions au vendeur** structurées (« Pouvez-vous fournir un certificat 3.1 ? », « Quelle est l'humidité mesurée ? ») avec réponse **ajoutée à la fiche** si le vendeur le souhaite.

## K9. Cohérence avec le reste de l'application

- **Prix suggéré** (maxi prompt § 6.2) : tient compte de la famille, de la nuance et de l'état quand le référentiel de prix le permet (sinon logique actuelle).
- **Documents** : le **certificat de cession** et la facture **reprennent la désignation, la nuance/essence/polymère et la version de la fiche** figée à l'achat.
- **Transaction** : snapshot `spec_snapshot` créé à la commande (comme pour les taux, complément n°2 § C2).
- **Impact RSE** : facteurs d'émission rattachés à la **famille/matière** de la fiche (aucun chiffre inventé).
- **Données de démonstration** : chaque lot du seed a une **fiche complète réaliste** pour au moins 4 familles (acier, aluminium, bois, plastique), avec **plusieurs niveaux de complétude et de provenance** (dont un lot « Fiche certifiée » avec certificat PDF **fictif** clairement étiqueté « document de démonstration »).

## K10. Données de référence (tables administrables, jamais codées en dur)
`spec_field_definitions`, **`reference_grades`** (famille, désignation, norme, plages de composition normatives, propriétés typiques, source, date, statut **À VALIDER**), `plausibility_ranges`, `usage_tags`, `hazard_questions`. Page admin « **Référentiels matières** » (édition, import/export CSV, journal des modifications). Aucun chiffre normatif n'est saisi de mémoire : **sourcé et vérifié, sinon laissé vide**.

---

# CHANTIER L — SUIVI DES FLUX RÉCURRENTS ET MODÈLE DE MACHINE LEARNING

## L0. Compréhension du besoin (à respecter)

Les usines **déposent des rebuts de façon plus ou moins régulière**. Un acheteur veut savoir **s'il peut compter sur une ou plusieurs sources de façon continue** pour **prévoir ses commandes** : **quand** la prochaine matière va arriver, **en quelle quantité**, **avec quelle fiabilité**, et donc s'il doit **compléter** auprès d'autres entreprises, **acheter du neuf en complément**, ou s'il peut **dépendre d'une seule source**. L'objectif est un **vrai outil de suivi de l'approvisionnement** (« radar d'approvisionnement »), alimenté par un **modèle de machine learning** et des statistiques sérieuses, **honnête sur son incertitude**.

Concepts :
- **Flux (`supply_flows`)** : une **source récurrente** = *(organisation vendeuse, famille, nuance/spécification regroupée, zone)*. Les lots d'un même flux partagent des caractéristiques proches (même matière, même nuance, plages dimensionnelles comparables, même procédé). Le flux est **créé/associé automatiquement** à la publication d'un lot (similarité sur la fiche du chantier K) et **confirmé ou corrigé par le vendeur** (« Ce lot fait partie de votre flux *Chutes S235 8–12 mm* »). Un vendeur peut aussi **déclarer** un flux (« je produis environ 2 t par semaine, toutes les semaines ») : c'est le **flux déclaré**, comparé ensuite au **flux observé**.
- **Besoin d'approvisionnement (`supply_needs`)** : un acheteur décrit un besoin **récurrent** (cahier des charges du chantier K8 + quantité par période + fréquence + délai de réaction + tolérance d'écart).
- **Suivi** : l'acheteur **suit** un ou plusieurs flux (« Suivre cette source ») et les rattache à un besoin.

## L1. Ce que voit chaque utilisateur

### Acheteur : outil « Approvisionnement » (nouvelle entrée de la navigation du **mode Acheter**)
1. **Mes besoins** : liste, avec pour chacun une jauge de **couverture prévue** et un **niveau de risque**.
2. **Vue d'un besoin** (écran principal du suivi) :
   - **Couverture prévue sur 4 / 8 / 12 semaines** : graphique en aires empilées par source (couleur par vendeur ou « Autres sources ») **avec bande d'incertitude (P10–P90)** comparée à la **ligne de besoin**.
   - **Probabilité de couverture** (« 82 % de chances de couvrir au moins 90 % de votre besoin sur les 8 prochaines semaines ») et **manque probable** (P90).
   - **Dépendance** : répartition par source (anneau), **indice de concentration** et alerte (« 78 % de votre besoin repose sur une seule usine : dépendance forte »).
   - **Calendrier des prochains dépôts attendus** par flux (**date attendue + fenêtre de confiance**, ex. « entre le 14 et le 19 décembre »).
   - **Recommandations d'action**, en français simple et chiffrées : *« Prévoyez ~0,8 t de neuf d'ici le 20 décembre »*, *« Ajoutez une 2ᵉ source : 3 flux compatibles à moins de 50 km »* (liste cliquable avec leurs profils de régularité), *« Votre source A est devenue irrégulière : surveillez »*.
   - **Scénarios « et si ? »** : *« Et si la source A s'arrête ? »*, *« Et si mon besoin augmente de 20 % ? »*, *« Et si j'ajoute le flux B ? »* — recalcul immédiat de la couverture et du risque.
3. **Alertes de suivi** (notifications + e-mail, paramétrables) : *dépôt attendu non arrivé*, *baisse de régularité d'une source*, *nouvelle source compatible*, *couverture prévue sous le seuil*, *source qui devient dominante*.
4. **Fiche « source » (flux)** : régularité, historique **simplifié**, tendance, qualité constante de la fiche (mêmes nuances ?), taux de conformité, avis — **dans les limites de confidentialité du § L5**.

### Vendeur : « Mes flux » (nouvelle entrée du **mode Vendre**)
- Liste de ses flux (déclarés et observés), **profil de régularité** tel que les acheteurs le voient, **conseils** (« Déclarez vos dépôts à date fixe pour gagner en fiabilité », « Votre flux S235 est demandé par 4 acheteurs suivis dans votre zone »).
- **Déclarer un flux récurrent** (fréquence, volume habituel, jours habituels, nuance) et **associer des lots** ; **programmer** des **dépôts prévisionnels** (« lot attendu vendredi ») qui apparaissent comme **annonces à venir** pour les acheteurs qui suivent le flux.
- Choix de **visibilité** (voir § L5).
- **Aucun engagement contractuel ni réservation de volume** dans cette version (pas de contrat-cadre, pas d'obligation de livrer ni d'acheter) : les prévisions sont **informatives**. À indiquer clairement dans l'interface et les CGU. (Contrats-cadres : **hors périmètre**, à noter dans `ROADMAP.md`.)

## L2. Modèle de données (en plus des tables du maxi prompt)
- `supply_flows` (vendeur, famille, spec_cluster (clé de regroupement), libellé, flux déclaré {fréquence, volume habituel, jours}, statut, visibilité, créé/maj).
- `flow_lots` (liens lot ↔ flux, confiance de l'association, confirmé par le vendeur).
- `flow_observations` (série **hebdomadaire par flux** : `week`, nombre de dépôts, quantité déposée, quantité vendue, délai de vente, conforme/litige, **calculée par tâche planifiée**).
- `flow_forecasts` (flux, date de calcul, **version du modèle**, horizon, `p10/p50/p90` des quantités par semaine, **date attendue du prochain dépôt + intervalle**, **score de régularité**, **catégorie**, **fiabilité du modèle** et **nombre d'observations**, indicateur « données insuffisantes »).
- `supply_needs`, `need_flow_links` (besoin ↔ flux suivis), `need_coverage_runs` (résultats de simulation : couverture, probabilité, manque P90, dépendance, recommandations).
- `model_registry` (versions, date d'entraînement, jeu de données, métriques de validation, statut actif/archivé), `ml_job_runs` (journal).
- **RLS** : un acheteur ne lit que ses besoins ; un vendeur ne lit que ses flux détaillés ; les **vues acheteur d'un flux** passent par une **vue SQL/route qui n'expose que les données agrégées autorisées** (§ L5).

## L3. Moteur de prévision : approche en 3 niveaux (honnête sur les données)

> **Réalité à respecter :** au démarrage, la plateforme a **peu d'historique**. Un modèle ML n'est utile que s'il a assez d'observations. L'application **doit donc fonctionner avec des méthodes statistiques robustes dès le premier jour** et **activer le ML seulement quand les données le justifient**, en l'affichant **clairement**.

**Niveau 0 — Statistiques transparentes (toujours disponible, dès 2 dépôts)**
- Intervalles entre dépôts (moyenne, médiane, **coefficient de variation**), **fréquence**, volume moyen par dépôt, **tendance** (hausse/baisse), **dernier dépôt**, retard par rapport au rythme habituel.
- **Score de régularité (0–100)** formule publique et documentée : régularité des intervalles (faible variabilité = score élevé), constance des volumes, **ponctualité** (dépôts à l'heure par rapport à l'attendu), ancienneté du flux, **stabilité de la fiche** (même nuance/spécification), **taux de lots conformes/sans litige**. Catégories : **Très régulier / Régulier / Irrégulier / Ponctuel / Données insuffisantes**.
- **Prévision de base** pour séries intermittentes (méthodes de type **Croston / SBA**, lissage exponentiel) + **estimation bayésienne avec ajustement vers une moyenne de la famille** quand il y a peu de points (évite les conclusions hâtives sur 2–3 dépôts).
- **Fourchettes** P10/P50/P90 par **simulation (Monte Carlo)** à partir des distributions estimées (**nombre de dépôts par semaine : loi de Poisson/binomiale négative ; quantité par dépôt : loi log-normale/gamma**), **graine aléatoire fixée** pour la reproductibilité des tests.

**Niveau 1 — Modèle de machine learning (activé par flux à partir d'un seuil d'observations, ex. ≥ 12 semaines d'historique et ≥ 6 dépôts, seuil configurable)**
- **Prévision probabiliste de la quantité hebdomadaire** et du **délai avant le prochain dépôt**, avec **intervalles** : au choix de l'agent, de façon **justifiée dans `DECISIONS.md`**, une approche simple et solide (ex. **régression quantile par arbres boostés** type LightGBM/scikit-learn avec variables retardées ; **modèle de survie/de risque** pour le « prochain dépôt » ; combinaison avec le niveau 0). Variables : retards (lags), moyennes glissantes, jour/semaine/mois (**saisonnalité**), nombre de dépôts récents, volatilité, ancienneté, **famille/nuance**, jours fériés/fermetures (calendrier annuel configurable, F), valeur **déclarée** du flux, indicateurs du **cours de la matière** si disponibles (F).
- **Modèle « global » + ajustement local** : un modèle entraîné sur **l'ensemble des flux** (partage d'information, utile quand chaque flux a peu de données) et corrigé par la dynamique propre au flux.
- **Classification de régularité** assistée par ML (profil : hebdomadaire stable, mensuel, saisonnier, en déclin, en croissance, erratique, ponctuel).
- **Détection d'anomalies et de ruptures** (dépôt manquant, baisse brutale, changement de spécification) pour les **alertes**.
- **Choix automatique** : pour chaque flux, utiliser **ML seulement s'il bat le niveau 0 en validation** ; sinon **retomber sur le niveau 0**. L'interface **indique toujours quel niveau a produit la prévision** (« Prévision statistique » / « Prévision ML ») et le **nombre d'observations**.

**Niveau 2 — Couverture du besoin acheteur (portefeuille de sources)**
- Pour un besoin : **flux compatibles** (même moteur de **compatibilité du chantier K8**, dans le **rayon** de l'acheteur) → **simulation conjointe** des quantités des flux suivis (Monte Carlo, plusieurs milliers de tirages) → **probabilité de couverture**, **manque P50/P90**, **dépendance** (part par source, **indice de concentration de Herfindahl–Hirschman**), **sensibilité** (« si la source A manque, couverture = … »).
- **Part captable** : une prévision de **production** ≠ quantité que **cet acheteur** obtiendra (**concurrence** entre acheteurs, lots qui partent plus vite). Estimer une **part captable** à partir de l'**historique réel de l'acheteur** (lots visés vs achetés, délai de réaction) et, à défaut, une **valeur prudente configurable** ; l'afficher et la rendre modifiable.
- **Recommandations** générées à partir de seuils configurables (probabilité cible, ex. 90 %) : quantité de **neuf à prévoir** (P90 du manque), **date limite de commande**, **sources complémentaires** à suivre (classées par compatibilité, régularité, distance), **alerte de dépendance**.

## L4. Mise en œuvre technique (choisir l'option la plus simple qui tourne sur l'infrastructure actuelle)
- Répertoire **`/ml`** versionné : **générateur de données synthétiques**, **pipeline d'entraînement**, **évaluation**, **export du modèle**, README. Python (scikit-learn, statsmodels et/ou LightGBM) **ou** implémentation TypeScript pour le niveau 0 dans l'application (`/lib/forecast`), derrière une **interface unique `ForecastEngine`** (adaptateurs `stats` et `ml`).
- **Exécution** : **tâche planifiée nocturne** (Vercel Cron, Supabase pg_cron ou GitHub Actions) qui met à jour `flow_observations`, calcule `flow_forecasts` et `need_coverage_runs` ; l'**inférence ML** s'exécute dans une **fonction Python serverless** ou un **job batch**, au choix de l'agent (le plus simple, sans coût fixe). **Recalcul immédiat** (léger, niveau 0 + simulation) à la demande quand l'utilisateur modifie un besoin ou lance un scénario.
- **Réentraînement périodique** (ex. mensuel) **si assez de nouvelles données**, **versionnement** des modèles (`model_registry`), **retour arrière** possible, **fiche modèle** (`docs/MODEL-CARD.md` : objectif, données, limites, métriques, biais, usage prévu et **non prévu**).
- **Sécurité** : aucun secret dans Git ; les jobs utilisent des **clés serveur** ; endpoints ML **non publics** (authentification par secret de tâche) ; entrées validées ; journaux sans données personnelles ; respect du **chantier I**.
- **Observabilité** : page admin **« Radar / ML »** : nombre de flux, part en niveau 0 vs ML, **métriques de validation** (MAE, erreur de quantile « pinball », **couverture réelle des intervalles P10–P90** — cible ≈ 80 %, **biais**), **dérive des données**, derniers jobs, bouton de **recalcul** et de **désactivation** (drapeau `FEATURE_FLOW_ML`), liste des flux sous-performants.

## L5. Confidentialité et loyauté (point critique)
- Les **volumes de rebuts révèlent des informations sur la production** d'une usine (point déjà identifié dans le dossier) : **un acheteur ne voit jamais l'historique brut d'un vendeur ni ses volumes exacts.**
- Ce que voit l'**acheteur** sur un flux : **catégorie de régularité**, **fourchette de volume arrondie** (ex. « 1 à 3 t / mois »), **fenêtre de prochain dépôt**, **tendance qualitative**, **stabilité de la fiche**, **taux de conformité**, avis, nombre de transactions. **Seuils d'agrégation** : pas de détail trop fin quand le flux a trop peu de points (risque de reconstitution).
- **Le vendeur contrôle** sa visibilité par flux : **Détail standard** (par défaut), **Minimal** (catégorie seule), **Masqué** (« Non communiqué », ce qui est signalé comme tel et peut réduire la confiance). Information claire et consentement dans les CGU/CGV et à la création du flux.
- **Équité** : la note de régularité **ne pénalise pas** un flux **ponctuel** (c'est une catégorie, pas une faute) ; elle compare à ce que le vendeur **déclare** quand il l'a fait. Aucune **sanction automatique** (pas de suspension) fondée sur le modèle.
- **Transparence** : bouton **« Comment est calculé ce score ? »** (explication en français simple, facteurs principaux, limites) ; les prévisions affichent **toujours** leur **incertitude** et le **niveau de données** ; **jamais de fausse précision** (pas de « 2,347 t »).
- **Limites à afficher** : la plateforme ne voit que **ce qui est déposé chez nous** ; un vendeur qui vend aussi ailleurs paraîtra plus irrégulier. Les prévisions sont **informatives, sans engagement**.

## L6. Expérience et motion (cohérent avec le complément UI/UX)
- Graphiques lisibles et **sobres** : bande d'incertitude qui **se trace**, jauge de couverture qui **se remplit**, curseurs de scénarios avec **recalcul fluide**, calendrier des prochains dépôts avec **fenêtres de confiance**, alertes qui **pulsent** une fois. Respect de `prefers-reduced-motion`.
- **Explications contextuelles** à chaque chiffre (« ? ») ; **état « données insuffisantes »** utile et illustré (« Encore 3 dépôts pour obtenir une prévision fiable ») au lieu d'un chiffre trompeur.
- Responsive mobile : cartes empilées, graphiques simplifiés, actions rapides (« Suivre », « Créer une alerte », « Voir sources compatibles »).

## L7. Données de démonstration et évaluation (indispensable pour démontrer le modèle sans mentir)
- **Générateur de séries synthétiques** réalistes sur **12 à 24 mois** pour ~15 flux représentant des profils variés : **hebdomadaire stable**, **bimensuel**, **mensuel**, **saisonnier** (creux d'été et de fin d'année), **en déclin**, **en croissance**, **erratique**, **ponctuel (un seul dépôt)**, **flux déclaré mais non tenu**, **rupture de spécification**. Paramètres et graine fixés dans le dépôt.
- **Étiquetage obligatoire** : tout ce qui vient de ces données est marqué **« Données de démonstration »** dans l'interface tant que les données réelles sont insuffisantes. **Aucune métrique de démo n'est présentée comme une performance réelle.**
- **Évaluation reproductible** (`npm run ml:eval` ou `make ml-eval`) : **validation par origine glissante (rolling-origin backtest)**, comparaison **ML vs niveau 0 vs référence naïve** (ex. « même intervalle que le précédent » et « même semaine l'an dernier »), métriques ci-dessus, **graphiques de calibration**, rapport écrit dans `docs/ML-EVAL.md`.
- **Critères d'acceptation du modèle** : sur les données synthétiques, (1) le ML ou le niveau 0 **bat la référence naïve** sur l'erreur absolue moyenne pour les flux réguliers ; (2) la **couverture des intervalles P10–P90 est comprise entre ≈ 70 % et 90 %** ; (3) pour un flux ponctuel ou à données insuffisantes, **l'application affiche « Données insuffisantes »** au lieu d'une prévision ; (4) les résultats sont **reproductibles** (graine fixée). Si un critère échoue, l'agent le **dit** dans `LIMITES.md` plutôt que de le masquer.

## L8. Tests obligatoires
- Unitaires : score de régularité (cas types : stable, erratique, ponctuel), prévisions niveau 0 (formes, bornes P10 ≤ P50 ≤ P90, non-négativité), simulation de couverture (somme des sources, concentration, scénario « source A stoppée »), part captable, seuils d'activation ML.
- Intégration : un lot publié est **associé à un flux** ; le vendeur confirme/corrige ; un acheteur suit un flux, crée un besoin, voit couverture/dépendance/recommandations ; un **dépôt manquant** déclenche une alerte ; le **recalcul** après modification du besoin est cohérent.
- **Confidentialité** : un acheteur **ne peut jamais** obtenir l'historique brut ni les volumes exacts d'un flux (test d'accès croisé RLS + test de l'API/vues) ; les niveaux de visibilité Minimal/Masqué s'appliquent.
- **e2e** : parcours « vendeur déclare un flux et publie des lots → acheteur suit la source → voit la couverture et la recommandation → reçoit une alerte de dépôt attendu ».
- Accessibilité (graphiques avec alternative textuelle/tableau), performances (calculs lourds **hors requête utilisateur** ; recalcul à la demande < 2 s), sécurité (endpoints de jobs protégés).

---

# CHANTIER M — REMETTRE EN VENTE UNE ANNONCE DÉJÀ PUBLIÉE (RÉUTILISER UN LOT PRÉCÉDENT)

## M0. Objectif
Quand un vendeur **sait qu'il aura de nouveau les mêmes chutes**, il doit pouvoir **remettre en vente une annonce déjà faite (vendue, expirée, annulée ou même encore en ligne) en quelques clics**, sans tout retaper : fiche technique, photos, prix, conditions, tout est repris, **sauf ce qui doit être revérifié** pour que l'annonce reste **honnête vis-à-vis de l'acheteur**. Ce chantier alimente aussi le chantier L (un lot republié est rattaché **au même flux**, ce qui nourrit la régularité).

## M1. Où et comment (parcours)
- Bouton **« Remettre en vente »** (icône + libellé) : sur chaque carte de **Mes lots** (vendus, expirés, annulés, brouillons anciens), dans le **détail d'une vente** terminée, dans la fiche d'un **flux** (« Dernier lot : remettre en vente »), dans le menu « … » de la carte, et en **raccourci du tableau de bord vendeur** (« Vos 3 derniers lots vendus : remettre en vente »). Sur mobile : appui long ou menu de la carte.
- Au clic : **assistant court (feuille/tiroir)** qui ouvre le **formulaire « Déclarer des chutes » pré-rempli** à l'étape de **vérification** et met en avant ce qui reste à confirmer. Objectif : **publier en moins de 30 secondes** si rien ne change (confirmer photos, quantité, prix → publier).
- **Autres entrées :** « **Dupliquer** » (crée un brouillon sans publier) ; « **Remettre en vente plusieurs lots** » (sélection multiple dans Mes lots, par exemple tout le flux hebdomadaire) ; **« Programmer »** (date de mise en ligne prévue : l'annonce devient un **dépôt prévisionnel** visible des acheteurs qui suivent le flux, voir L1) ; **rappel récurrent** facultatif (« Chaque vendredi, proposez-moi de remettre en vente mon flux *Chutes S235 8–12 mm* » → **notification avec lien direct**, jamais de publication automatique).
- **Disponible dans les trois portes d'entrée :** formulaire (photo), **Excel/CSV** (bouton « Exporter mes lots précédents comme modèle » : fichier prérempli avec les fiches, à ajuster en quantité puis à réimporter) et **API** (`POST /api/v1/lots/{id}/duplicate` avec surcharges de champs ; `POST /api/v1/lots/{id}/republish`), selon la formule (la duplication simple est **disponible pour toutes les formules** ; la sélection multiple, l'export Excel et l'API suivent les droits Volume/Connecté du complément n°2, via `getEntitlements`).

## M2. Ce qui est repris, ce qui doit être revérifié, ce qui n'est jamais copié

**Repris automatiquement (modifiable) :** famille, désignation/nuance/essence/polymère, **toute la fiche technique** (composition, propriétés, dimensions, traitements, procédé de coupe, conditionnement, stockage), **conditions d'enlèvement**, adresse d'enlèvement, usages recommandés, **flux associé**, modèle de fiche utilisé, **description**, mode de livraison préféré.

**Repris mais marqué « à confirmer » (le vendeur doit valider explicitement avant de publier) :**
- **Photos** : les photos précédentes sont **proposées** mais **au moins une photo doit être confirmée ou ajoutée pour ce nouveau lot** (règle « 1 photo minimum » inchangée). Message clair : « Ces photos viennent de votre lot précédent. Ajoutez au moins une photo récente si l'aspect a changé. » Possibilité de **tout remplacer**, d'**en ajouter** (jusqu'à 8) ou de **garder les anciennes**. Les photos d'un lot copié portent l'indication interne « reprise du lot n° X ».
- **Quantité, nombre de pièces, poids estimé** : **champs vides ou préremplis en grisé « précédente valeur : … »** et **à confirmer** ; **le poids réel n'est jamais copié** (la pesée du nouveau lot fait foi).
- **Prix** : proposé à partir de **3 repères affichés** — *prix du dernier lot vendu*, *prix suggéré actuel* (référentiel de prix à jour), *historique de vos ventes* — avec l'**écart** et le **net vendeur recalculé avec les droits actuels** (complément n°2 § C). Le vendeur choisit ; rien n'est repris en silence si le référentiel a bougé de façon notable (**alerte « le prix de référence a changé de X % »**).
- **Documents joints** (certificat matière, FDS, rapport d'analyse) : repris comme « **document du lot précédent — à confirmer ou remplacer** ». **Un certificat ne s'applique pas automatiquement à un nouveau lot** (le numéro de coulée ou de lot peut différer) : tant qu'il n'est pas **confirmé comme valable pour ce lot**, il **n'est pas affiché à l'acheteur** et la provenance associée **redescend à « Déclaré par le vendeur »** (plus de badge « Certificat joint »). Les champs **numéro de lot / coulée / date de mesure d'humidité** sont **vidés** et à renseigner.
- **Disponibilité** : « ponctuelle ou récurrente » et fréquence (utile pour L).

**Redemandé à chaque republication (jamais repris) :**
- La **déclaration de non-dangerosité** et ses questions associées (chantier K7) : **cochée à nouveau** à chaque publication.
- La **qualification déchet / sous-produit** si elle est à confirmer.
- **Date de mise en ligne, date d'expiration, statut, identifiant du lot.**

**Jamais copiés :** transactions, acheteurs, messages, notes et avis, **snapshot de fiche et de taux** des ventes passées, documents générés (cession, facture, registre), identifiants Stripe, poids réel, historique de litige, favoris et alertes des acheteurs.

## M3. Garde-fous et cohérence
- **Lien de filiation** : `lots.source_lot_id` (nouveau lot → lot d'origine) et compteur « **déjà vendu N fois** » sur la fiche du modèle ; visible du vendeur (et, sous forme de **« source régulière »**, des acheteurs via les règles de confidentialité du chantier L5, sans détail brut).
- **Pas de doublon involontaire** : si le lot d'origine est **encore en ligne ou réservé**, l'assistant l'indique (« Ce lot est toujours disponible ») et demande de confirmer qu'on souhaite **un lot supplémentaire** (avec un **nouveau poids/quantité**).
- **Revalidation automatique de la fiche** : la fiche reprise est **revalidée contre les définitions de champs et les référentiels actuels** (champ devenu obligatoire, liste de valeurs mise à jour, plage plausible modifiée) ; les écarts sont listés et à corriger **avant** publication.
- **Intégrité de l'offre** : republier ne doit **jamais** laisser croire que le stock existe déjà s'il n'existe pas. Texte d'engagement à cocher : « **Je confirme que cette matière est disponible à la date de mise en ligne.** » Pour les **dépôts prévisionnels programmés**, l'annonce est **clairement étiquetée « Disponible à partir du … »** et **n'est pas achetable** avant cette date (pas de paiement possible sur un stock non encore disponible).
- **Publication jamais automatique** : même pour un rappel récurrent ou une programmation, **une confirmation humaine finale est exigée** (quantité et photo confirmées) ; sinon le brouillon reste en attente et le vendeur est relancé.
- **Fiche, flux et ML** : le nouveau lot est **rattaché automatiquement au même flux** que le lot d'origine (confirmation silencieuse, modifiable) ; sa publication met à jour `flow_observations` ; si le vendeur republie **à rythme régulier**, la **régularité** du flux s'améliore naturellement.
- **Sécurité et droits** : seule l'organisation propriétaire du lot (ou ses membres autorisés) peut le dupliquer ; vérifications **côté serveur** et **RLS** ; aucune fuite de données de l'ancien acheteur ; validations Zod ; photos et documents **copiés par référence sécurisée** (pas de nouvelle URL publique), avec **suppression de l'ancien fichier sans casser** le lot d'origine (copie logique ou comptage de références). Journal d'audit (« lot X dupliqué depuis lot Y par utilisateur Z »).
- **Plafonds et abus** : limites raisonnables de duplications par minute/jour pour éviter le spam d'annonces.

## M4. Expérience (cohérent avec le complément UI/UX)
- **Bouton « Remettre en vente »** bien visible, avec une micro-animation de **duplication** (la carte se dédouble, le nouveau brouillon glisse vers « Mes lots » en statut *Brouillon à confirmer*).
- **Écran de confirmation en une seule page** : en haut **ce qui est repris** (liste compacte repliable), puis **« À confirmer avant de publier »** : photos, quantité/poids, prix (avec les repères), documents, déclaration de non-dangerosité, disponibilité. Chaque point devient **vert avec une coche** une fois validé ; le bouton **« Publier »** s'active quand tout est validé. **Aperçu de la fiche** telle que l'acheteur la verra avant publication.
- **Comparaison « Avant / maintenant »** : pour la quantité et le prix, afficher l'ancienne valeur discrètement à côté du champ.
- **Mobile d'abord** : parcours utilisable d'une main sur smartphone en atelier ; clavier numérique pour les quantités ; **appareil photo** immédiatement accessible pour ajouter une photo récente.
- Sélection multiple : **cases à cocher**, barre d'actions « Remettre en vente (N) », tableau récapitulatif avec les champs à confirmer **par lot** (quantité, photo) en saisie rapide.

## M5. Tests et critères d'acceptation
- **Unitaires :** règles de copie (ce qui est repris / à confirmer / jamais copié), rétrogradation de la provenance « Certificat joint » après duplication, remise à zéro du poids réel, revalidation contre des définitions modifiées, calcul du net vendeur avec les droits **actuels** (pas ceux du lot d'origine).
- **Intégration/e2e :** un lot **vendu** est remis en vente en 3 étapes (confirmer photo, saisir quantité, confirmer prix) ; un lot **expiré** idem ; le nouveau lot est **rattaché au même flux** ; un lot **encore en ligne** déclenche l'avertissement de doublon ; **un document non confirmé n'est pas visible par l'acheteur** ; la déclaration de non-dangerosité est **redemandée** ; **aucune photo** = impossible de publier ; la **programmation** crée un lot « Disponible à partir du … » **non achetable** avant la date ; la **sélection multiple** crée N brouillons correctement ; l'**API** `duplicate` respecte les droits de la formule et les validations.
- **Sécurité/accès :** une autre organisation ne peut **pas** dupliquer ou lire un lot ; **aucun** transfert de messages, avis, snapshots ou identifiants de paiement.
- **Critère d'acceptation :** un vendeur remet en vente un lot précédent **en moins de 30 secondes** quand rien n'a changé, sans jamais publier d'information **périmée ou trompeuse** (photos non confirmées, certificat non revalidé, poids réel hérité, déclaration non renouvelée).

---

# ORDRE DE RÉALISATION ET LIVRABLES

**Ordre :** 1) audit rapide (lots, formulaire, import Excel, API, catalogue) → **K1** (moteur de formulaire + définitions + stockage) → **K2/K3** (champs et référentiels, familles acier, aluminium, bois, plastique en priorité) → **K4/K5/K7** (provenance, complétude, documents, garde-fou) → **K6** (UX de dépose) → **K8/K9** (fiche lot, filtres, comparateur, cahier des charges, PDF, snapshot, litiges) → **M** (remettre en vente : bouton, assistant de confirmation, duplication multiple/programmée, Excel/API, garde-fous) → **L2** (modèle de données des flux) → **L3 niveau 0 + L1/L5** (suivi, confidentialité, outil Approvisionnement) → **L3 niveau 2** (couverture) → **L3 niveau 1 + L4** (ML, jobs, admin) → **L7/L8** (démo, évaluation, tests) → documentation.
À chaque étape : l'application **compile, tourne, passe les tests**, commit, push (§ 13 bis).

**Livrables :** code, migrations, **seed enrichi** (fiches complètes, flux synthétiques étiquetés « démo »), répertoire `/ml`, `docs/MODEL-CARD.md`, `docs/ML-EVAL.md`, `DECISIONS.md` (choix de modèle, seuils, hypothèses), `LIMITES.md` (données insuffisantes, référentiels à valider, **responsabilité du vendeur sur la fiche**, prévisions non contractuelles), mise à jour de l'OpenAPI (specs, flux), README, `ETAT.md`.

**Critères d'acceptation globaux :** un vendeur **remet en vente un lot précédent en quelques clics** sans rien retaper, avec les points à reconfirmer (photos, quantité, prix, documents, déclaration) ; un vendeur dépose un lot avec une **fiche technique complète adaptée à sa matière** (obligatoires imposés, provenance, complétude) ; un acheteur **filtre par spécification, compare, voit la compatibilité avec son cahier des charges** et télécharge la **fiche PDF** ; la fiche est **figée dans la transaction** ; les lots sont **rattachés à des flux** ; un acheteur **suit des sources, voit sa couverture prévue avec incertitude, sa dépendance et des recommandations chiffrées** ; les prévisions sont **honnêtes** (données insuffisantes affichées, aucun volume exact d'un vendeur divulgué) ; le **modèle est évalué** et ses limites documentées ; **aucune valeur normative ou chimique inventée**.

**Commence par l'audit, puis suis l'ordre ci-dessus sans me demander de confirmation, en notant tes hypothèses dans DECISIONS.md, et sauvegarde sur Git selon le § 13 bis du maxi prompt.**
