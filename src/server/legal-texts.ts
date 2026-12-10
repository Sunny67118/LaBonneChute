/** Modèles de textes juridiques — À FAIRE VALIDER PAR UN JURISTE. Modifiables dans l'admin. */
export const LEGAL_BANNER = "Modèle à valider par un juriste — projet étudiant, ne constitue pas un conseil juridique.";

export const LEGAL_TEXTS: { slug: string; title: string; body: string }[] = [
  {
    slug: "cgu",
    title: "Conditions générales d'utilisation et de vente (place de marché)",
    body: `1. Objet
La Bonne Chute est une place de marché B2B qui met en relation des entreprises vendant des chutes de production et des entreprises acheteuses situées à proximité. La Bonne Chute agit comme tiers de confiance numérique : elle gère l'annonce, la suggestion de prix, le paiement sécurisé (via un prestataire de paiement agréé), les documents et la preuve d'impact. Elle ne stocke, ne détient, ne transporte et n'achète jamais la matière.

2. Inscription
L'inscription et le dépôt d'annonces sont gratuits. Chaque organisation fournit un SIRET valide ; La Bonne Chute peut vérifier l'identité et l'activité via les bases publiques et suspendre un compte en cas d'anomalie.

3. Prix et frais
Le vendeur fixe son prix (une suggestion entre 40 et 60 % du prix du neuf lui est proposée). L'acheteur paie le prix affiché majoré de frais de service (6 % par défaut). Le vendeur en formule Essentiel supporte une commission (6 % par défaut) ; les formules Volume et Connecté n'ont pas de commission vendeur. Les tarifs en vigueur sont affichés dans l'application.

4. Paiement sécurisé
Le paiement est encaissé par le prestataire de paiement (Stripe Connect) pour le compte du vendeur et conservé jusqu'à la confirmation de réception par l'acheteur, ou jusqu'à libération automatique après le délai affiché en l'absence de litige. La pesée à la réception fait foi.

5. Interdiction de contournement
Les coordonnées complètes des parties ne sont communiquées qu'après paiement. Il est interdit d'utiliser la plateforme pour contacter une contrepartie puis conclure la transaction en dehors de celle-ci. Le paiement sécurisé, les documents et le certificat d'impact n'existent que pour les transactions réalisées sur la plateforme.

6. Qualité et litiges
Le vendeur décrit honnêtement la matière (photos obligatoires, fiche descriptive standard). En cas de non-conformité, l'acheteur ouvre un litige avec photos avant la libération des fonds ; La Bonne Chute arbitre (remboursement total, partiel ou libération).

7. Confidentialité des données d'usine
Les volumes de chutes révèlent des informations sur la production. La Bonne Chute ne publie jamais de données nominatives agrégées et n'utilise les données transmises (y compris via API/ERP) que pour fournir le service.

8. Reconnaissance photo
Analyse des photos : pour pré-remplir l'annonce, les photos du lot (redimensionnées, sans métadonnées ni position GPS) et la précision éventuellement saisie sont envoyées à un prestataire d'analyse par intelligence artificielle — Google (API Gemini) par défaut, Anthropic (Claude) en secours. Aucune autre donnée n'est transmise (ni SIRET, ni nom, ni adresse, ni e-mail). La proposition est indicative : vous vérifiez chaque champ et la pesée réelle fait foi. Vous pouvez toujours remplir l'annonce à la main. Avec votre accord, les prédictions et vos corrections sont conservées pour mesurer et améliorer la précision.

9. Qualification juridique
La qualification « déchet » ou « sous-produit » d'une chute relève de la responsabilité du producteur et doit être confirmée par un juriste. Le bordereau de suivi Trackdéchets est facultatif pour les déchets non dangereux ; la tenue du registre chronologique est, elle, obligatoire pour le producteur.

10. Flux récurrents et prévisions d'approvisionnement
Les lots d'un même vendeur portant sur une matière comparable sont regroupés en « flux », que le vendeur peut corriger. La Bonne Chute calcule un score de régularité (formule publiée sur la page d'aide) et des prévisions de dépôts à partir des seuls dépôts faits sur la plateforme. Ces prévisions sont informatives : elles n'engagent ni le vendeur à déposer, ni l'acheteur à acheter, et ne constituent ni une réservation ni un contrat-cadre. Les acheteurs ne voient jamais l'historique détaillé ni les volumes exacts d'un vendeur ; le vendeur choisit le niveau de visibilité de chacun de ses flux.

9. Assistant IA (Chuti)
Chuti est un assistant fondé sur l'intelligence artificielle, pas un humain. Ses réponses sont indicatives : seules les pages du site, les documents et les tarifs en vigueur font foi. Il agit avec les droits de l'utilisateur connecté, ne paie, ne publie, ne modifie un abonnement et ne supprime rien : il peut préparer un brouillon ou un réglage que l'utilisateur confirme lui-même. Il ne donne pas d'avis juridique, fiscal ou financier.`,
  },
  {
    slug: "confidentialite",
    title: "Politique de confidentialité (RGPD)",
    body: `Responsable de traitement : La Bonne Chute (projet étudiant — coordonnées à compléter).
Données traitées : identité et coordonnées professionnelles des utilisateurs, données d'organisation (SIRET, adresse), annonces, photos, transactions, messages.
Finalités : fourniture du service de place de marché, paiement sécurisé, génération des documents, sécurité, amélioration du service (prédictions IA, uniquement avec consentement).
Bases légales : exécution du contrat, obligations légales (facturation, registre), intérêt légitime (sécurité), consentement (amélioration IA).
Durées : compte actif + 3 ans ; documents comptables 10 ans ; registre des déchets au moins 3 ans.
Destinataires : prestataires techniques (hébergement UE privilégié, paiement Stripe, e-mail) liés par contrat (DPA) ; analyse des photos de lots par Google (API Gemini), et Anthropic (Claude) en secours : seules les photos ré-encodées sans métadonnées et la précision saisie leur sont envoyées, jamais vos coordonnées. Ces prestataires peuvent traiter les données hors de l'Union européenne, dans le cadre de clauses contractuelles types.
Vos droits : accès, rectification, effacement, portabilité, opposition. Export et suppression disponibles dans Paramètres → Mes données. Réclamation possible auprès de la CNIL.

Assistant IA (Chuti) : vos questions, la page consultée (sans nom, e-mail, SIRET ni adresse) et des résultats réduits sont envoyés à un prestataire d'IA — Google (API Gemini) par défaut, Anthropic (Claude) si configuré — pour produire la réponse. Les numéros de carte, IBAN et mots de passe détectés sont masqués avant envoi. Les conversations des utilisateurs connectés sont conservées 90 jours par défaut puis supprimées ; elles peuvent être supprimées à tout moment depuis l'assistant et ne servent pas à entraîner un modèle. Les visiteurs non connectés ne voient leur conversation conservée que dans leur navigateur, le temps de la session.`,
  },
  {
    slug: "mentions-legales",
    title: "Mentions légales",
    body: `Éditeur : La Bonne Chute — projet étudiant (Icam, module INNO-ECO). Responsables de publication : les fondateurs (à compléter).
Hébergement : Vercel Inc. (application) et Supabase (base de données, région UE) — à confirmer lors du déploiement.
Site vitrine : https://labonnechute.vercel.app/
Tarifs indicatifs, susceptibles d'évoluer après validation auprès des usines.`,
  },
  {
    slug: "methodologie",
    title: "Méthodologie du certificat d'impact (ODD 12)",
    body: `Indicateurs : matière détournée de la benne (t), matière vierge économisée (t réutilisées, par matière), émissions évitées (kg CO2e), distance moyenne vendeur-acheteur (km), revenus rendus aux PME (€).
Formule : CO2 évité = tonnes réutilisées × facteur d'émission de la matière neuve − émissions du transport (tonnes × km × facteur transport).
Sources : facteurs d'émission issus de la Base Empreinte de l'ADEME, saisis, datés et validés par l'équipe dans l'application. Tant qu'un facteur n'est pas renseigné, aucun chiffre CO2 n'est affiché (« CO2 non calculé »).
Limites : le gain n'est réel que si l'acheteur aurait sinon acheté de la matière neuve. Pour les métaux, une partie de la matière aurait été recyclée : le gain réel se mesure par rapport au recyclage. Ce certificat est un relevé d'impact : il n'ouvre droit à aucune compensation d'émissions et ne peut être ni vendu ni échangé.
Vérification : chaque certificat porte un identifiant unique vérifiable publiquement sur /verifier/[identifiant].
Cibles ODD : 12.2, 12.5, 12.6.`,
  },
  {
    slug: "dpa",
    title: "Accord de traitement des données (DPA) — modèle",
    body: `Le présent modèle encadre les traitements réalisés par La Bonne Chute pour le compte des organisations clientes, notamment les données transmises via API ou connecteur ERP/MES : objet, durée, nature et finalité, catégories de données, obligations du sous-traitant (confidentialité, sécurité, sous-traitants ultérieurs listés, assistance, notification des violations sous 72 h, suppression ou restitution en fin de contrat, audits).`,
  },
  {
    slug: "registre-traitements",
    title: "Registre des traitements (modèle)",
    body: `1. Gestion des comptes et organisations — base : contrat — durée : compte actif + 3 ans.
2. Annonces et photos — base : contrat — durée : 3 ans après clôture.
3. Paiements et facturation — base : obligation légale — durée : 10 ans.
4. Registre des déchets — base : obligation légale du producteur — durée : au moins 3 ans.
5. Messagerie et litiges — base : contrat / intérêt légitime — durée : 3 ans.
6. Analyse des photos par un prestataire d'IA (Google Gemini, Anthropic en secours) — base : exécution du contrat (pré-remplissage) — données : photos sans métadonnées + précision saisie — durée côté plateforme : journal technique 12 mois, cache d'analyse 30 jours.
6 bis. Amélioration de la reconnaissance photo (prédictions et corrections) — base : consentement — durée : 2 ans.
7. Prospection B2B (CRM) — base : intérêt légitime — durée : 3 ans après le dernier contact.`,
  },
];
