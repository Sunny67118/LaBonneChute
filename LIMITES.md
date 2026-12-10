# Limites connues et points à valider

La Bonne Chute est un **projet étudiant**. Les points ci-dessous doivent être validés avant tout usage réel. Le bandeau « Projet étudiant — tarifs indicatifs » reste affiché tant qu'ils ne le sont pas.

## 1. À faire valider par des professionnels

| Sujet | État | Qui |
|---|---|---|
| **Qualification déchet / sous-produit** (art. L541-4-2 du Code de l'environnement) de chaque type de chute | Choix par lot : `déchet`, `sous-produit` ou `à confirmer`. Il détermine le modèle de certificat de cession. **Aucune validation juridique.** | Juriste en droit de l'environnement |
| **Modèles de documents** : certificat de cession (deux variantes), factures, registre, certificat d'impact | Générés automatiquement avec la mention « Modèle à valider par un juriste » | Juriste et expert-comptable |
| **CGU, politique de confidentialité, mentions légales, DPA, registre des traitements** | Modèles rédigés, modifiables dans `/admin/textes`, **non validés** | Juriste, DPO |
| **TVA** : factures TTC avec TVA ventilée à 20 %, statut d'intermédiaire de la plateforme | Hypothèse D-P3 | Expert-comptable |
| **Schéma de paiement** : charges et virements séparés Stripe Connect, retenue jusqu'à réception | Hypothèse D-P1 : conformité avec les conditions Stripe Connect et le statut d'intermédiaire de paiement à confirmer | Stripe, juriste |
| **Facteurs d'émission** (kg CO2e/t) | **Vides** : le CO2 évité n'est jamais affiché tant que l'administrateur n'a pas saisi un facteur sourcé (Base Empreinte ADEME) | Équipe, source ADEME |
| **Prix de référence** (neuf et recycleur, en €/t) | Seul l'acier a une fourchette complète (neuf 750–1 000 €/t, recycleur 110–190 €/t). Bois et plastique ont un prix recycleur négatif (−250 à −150 €/t). L'aluminium n'a qu'un avertissement ; inox et cuivre/laiton sont à compléter. Tout est marqué « À VALIDER ». | Enquête terrain auprès des usines et des recycleurs |
| **Grille tarifaire** : Essentiel 0 €/mois avec 6 % de commission ; Volume 159 €/mois ; Connecté 299 €/mois + 1 500 € de mise en service ; 6 % de frais acheteur | Modifiable dans `/admin/referentiels`. À tester auprès des usines. | Équipe |

## 2. Fonctionnalités simulées ou partielles

Elles sont visibles dans l'application et signalées comme telles.

| Fonctionnalité | Ce qui est simulé | Pour la rendre réelle |
|---|---|---|
| Paiement sans Stripe | Bouton « Confirmer le paiement simulé ». Les virements ne sont qu'écrits en base. | Variables `STRIPE_*` (voir README) |
| Onboarding Stripe Connect sans clé | Compte vendeur `acct_simule_…` | `STRIPE_SECRET_KEY` |
| Abonnements sans clé | Changement de formule immédiat, essai de 30 jours simulé, pas de prélèvement | Prix Stripe dans `/admin/referentiels` |
| Reconnaissance photo sans clé | Formulaire guidé, sans proposition automatique | `ANTHROPIC_API_KEY` |
| Transporteur | `DemoCarrier` : devis = forfait + prix au km des transporteurs saisis en admin, réservation fictive | Brancher l'API d'un transporteur partenaire (interface `CarrierProvider`) |
| Trackdéchets | `disabled` (défaut) ou `simulation` (identifiant fictif journalisé). Le mode `api` n'est **pas implémenté**. | Implémenter l'appel GraphQL Trackdéchets (compte et jeton requis) |
| E-mails sans Resend | Écrits dans la console et lisibles dans `/admin/emails` | `RESEND_API_KEY` |
| Ajustement du prix selon la pesée réelle | Pas d'ajustement automatique : le certificat est régénéré au poids réel, et un écart se règle par un litige avec remboursement partiel | Décision produit à confirmer |
| Connecteurs ERP/MES natifs | Non réalisés. L'API REST v1 et les webhooks sont disponibles. | Choisir l'ERP prioritaire (ROADMAP) |
| Notifications push mobiles | Non réalisées. La PWA est installable et une page hors ligne existe. | Web Push (ROADMAP) |
| Vérification d'identité des entreprises | Contrôle de forme du SIRET (Luhn) et préremplissage SIRENE. Validation manuelle par l'administrateur. | KYC Stripe en production |

## 3. Limites techniques

- **Base locale PGlite** : un seul processus à la fois. Arrêter `npm run dev` avant `npm run db:reset`. En production, utiliser Postgres (Supabase).
- **Distance** : haversine en SQL, sans index spatial. Cela suffit pour quelques dizaines de milliers de lots ; au-delà, passer à PostGIS (`supabase/optional/postgis.sql`).
- **Limitation de débit** stockée en base : suffisante pour le démarrage. Prévoir Redis/Upstash si le trafic augmente.
- **Tâches planifiées** : une exécution quotidienne via Vercel Cron (offre gratuite). L'annulation des paiements en attente depuis plus de 2 h n'a donc lieu qu'une fois par jour, sauf si le cron est plus fréquent (offre payante ou planificateur externe).
- **RLS** : verrouillage total côté base, autorisation dans le code serveur (DECISIONS D5). Toute nouvelle route doit passer par `requireOrg` ou `requireApiOrg`.
- **Tests e2e** : le parcours A et la navigation de toutes les pages sont couverts. Les parcours B à E sont couverts par les tests d'intégration du moteur, pas par Playwright.
- **Accessibilité** : composants conçus pour le mobile (cibles de 44 px, libellés, contrastes), mais sans audit RGAA complet.

## 4. Complément n°2 — photos

- **Photos de démonstration = illustrations générées.** Aucune photo CC0 de chutes industrielles n'a été ajoutée au dépôt (vérification de licence impossible sans source sûre ; pas de lien direct vers des images externes). Le jeu d'essai produit une illustration procédurale par matière/forme, traitée par la même chaîne que les vraies photos ; les cartes affichent donc un vrai `<img>` responsive. Pour de vraies photos : les déposer dans `seed/photos/` (CC0 uniquement, crédits dans `seed/photos/CREDITS.md`).
- **HEIC** : converti côté serveur par `heic-convert` (décodeur en WebAssembly, ~1 s par photo de 12 Mpx). Les navigateurs autres que Safari ne savent pas afficher l'aperçu local d'un HEIC : une icône remplace la vignette pendant l'envoi.
- **Indication « photo sombre / floue »** : heuristique (luminance moyenne, netteté par laplacien) calculée sur la variante 800 px. Indicative, jamais bloquante.
- **Stockage en base (Vercel + Neon)** : les 6 variantes d'une photo pèsent ~150 à 400 Ko au total. À partir de quelques milliers de lots, passer à Supabase Storage (bucket privé, déjà pris en charge par `STORAGE_DRIVER=supabase`).
- **Import par URL (Excel / API)** : HTTPS public uniquement, sans redirection, 10 s et 10 Mo maximum par image. Un hébergeur qui redirige (ex. lien de partage) est refusé : fournir l'URL directe du fichier. Une ligne Excel sans photo est importée **en brouillon**.

## 5. Complément n°2 — analyse des photos (Gemini)

- **Conditions de traitement des données de Google à vérifier.** Selon l'offre Gemini utilisée, les garanties diffèrent : les conditions de l'offre gratuite de l'API Gemini autorisent Google à utiliser les contenus envoyés pour améliorer ses produits (avec relecture humaine possible), celles de l'offre payante ne le font pas. **Avant la production : activer la facturation sur le projet Google de la clé (ou utiliser Vertex AI) et relire les conditions en vigueur.** Point à faire valider avec le DPA.
- **Clé Gemini passée par une conversation de développement** : elle doit être **régénérée** avant la mise en production (voir SECURITY.md).
- **Modèle** : `gemini-3.5-flash` par défaut. `gemini-3.8-flash` (plus récent) renvoyait des erreurs 503 « forte demande » au moment du développement ; il est utilisable par `GEMINI_MODEL`, avec repli automatique sur `GEMINI_FALLBACK_MODEL`.
- **Précision non mesurée sur de vraies photos** : les tests utilisent des réponses simulées et des illustrations générées. La page `/admin/ia` mesure la précision réelle (matière correcte, poids final dans la fourchette, écart moyen) à partir des corrections des ateliers ayant donné leur consentement.
- **Coûts** : estimation à partir des jetons renvoyés par l'API et d'un tarif saisi dans `AI_COST_*_PER_MTOK` ; la facture du fournisseur fait foi.
- **Zones détectées** : cadres approximatifs fournis par le modèle, purement indicatifs (aide visuelle).
- **Délai** : 25 s maximum (nouvelles tentatives comprises) ; au-delà, saisie manuelle. Le vendeur peut aussi passer en saisie manuelle sans attendre.

## 6. Complément n°2 — profils et réactions
- Les réactions apparaissent chez l'interlocuteur avec jusqu'à 5 s de décalage (interrogation périodique, pas de canal temps réel serveur).
- Pas de notification quand quelqu'un réagit à un message.
- Le nom du vendeur n'est pas cliquable sur les cartes du catalogue (la carte est déjà un lien) ; il l'est sur la fiche du lot.
- Les litiges n'ont pas de fil de discussion propre : les profils sont cliquables dans la messagerie du lot et dans la transaction.

## 7. Recherche intelligente
- Premier chargement du modèle (fonction `/api/search/embed` froide) : environ 10 à 20 s. Pendant ce temps, la recherche fonctionne par mots-clés ; l'ouverture du catalogue réveille le modèle à l'avance.
- Le lexique d'usages (`src/lib/search-lexicon.ts`) est écrit à la main : il couvre les matières et nuances du catalogue de démo, à compléter avec les vraies annonces.
- Classement en mémoire : adapté à quelques milliers de lots ; au-delà, passer à pgvector.


## 8. Fiche technique matière (chantier K)
- **Responsabilité du vendeur** : la fiche est déclarative ; la plateforme vérifie la cohérence (bornes, composition vs nuance, poids vs volume × densité) mais ne contrôle pas la matière. Les mentions « valeur normative, non mesurée » et « estimé par l'IA — à confirmer » le rappellent à l'acheteur.
- **Référentiels à valider** : toutes les définitions, nuances, plages plausibles et questions de dangerosité sont « À VALIDER » (métallurgiste, menuisier, plasturgiste, juriste déchets). Seules 4 nuances ont une composition sourcée.
- Le cache des référentiels (30 s) est par instance : sur Vercel, une modification admin peut mettre jusqu'à 30 s à apparaître partout.
- Les certificats en PDF ne sont pas lus automatiquement (images seulement) ; la confirmation d'un certificat repose sur le vendeur, pas sur un contrôle de la plateforme.
- Le verdict de compatibilité est calculé sur les 500 lots les plus récents d'une matière ; au-delà, passer à un calcul SQL.
- Prix par nuance non implémenté (voir DECISIONS).

## 9. Remettre en vente (chantier M)
- La confirmation « photo récente » repose sur la déclaration du vendeur : la plateforme ne vérifie pas que la photo gardée correspond au nouveau lot.
- La route API `republish` publie en un appel : c'est l'ERP qui atteste la quantité, les documents et la non-dangerosité, sous la responsabilité du vendeur.
- Pas d'animation de duplication ni de saisie rapide en tableau pour la sélection multiple : chaque brouillon se confirme sur sa page (filtre « à confirmer » dans Mes lots).
- Les rappels partent au passage du cron quotidien (pas à une heure précise).

## 10. Flux récurrents et prévisions (chantier L)
- **Aucune donnée réelle** : le modèle, les seuils et les valeurs a priori par famille sont réglés et évalués sur des séries **synthétiques** (« Données de démonstration »). Les métriques de `docs/ML-EVAL.md` ne sont pas une performance réelle ; il faudra plusieurs mois de flux réels pour la mesurer.
- **Critères d'acceptation** (calculés dans `docs/ML-EVAL.md`) : (1) battre la référence naïve sur les flux réguliers : atteint ; (2) couverture P10–P90 entre 70 et 90 % : **atteint pour le ML (74–81 %) ; non atteint pour le niveau 0 à 1 semaine** (92 %, fourchette trop large ; chiffres du jeu étendu de 63 sources, voir § 11) ; (3) « Données insuffisantes » pour un flux ponctuel : atteint ; (4) reproductibilité : atteinte.
- La plateforme ne voit que les dépôts faits chez elle : un vendeur qui vend aussi ailleurs paraît moins régulier.
- Couverture : les sources sont supposées indépendantes (une baisse générale de l'activité industrielle touche toutes les sources en même temps et n'est pas modélisée).
- Part captable par défaut (50 %) et valeurs a priori par famille : **À VALIDER** avec les premiers pilotes.
- Prévisions **non contractuelles** : ni réservation, ni engagement de volume, ni contrat-cadre (hors périmètre, voir ROADMAP.md).
- Les recommandations (« prévoyez environ 3 t de matière neuve d'ici le … ») sont des ordres de grandeur arrondis, pas des quantités à commander telles quelles.
- **Responsabilité du vendeur sur la fiche** : le regroupement en flux s'appuie sur la fiche déclarée ; une fiche erronée fausse le flux et ses prévisions.
- Les clauses CGU ajoutées ne s'appliquent qu'aux bases neuves (les textes déjà en base ne sont pas écrasés) : à mettre à jour depuis `/admin/textes` en production.

## 11. Complément n° 5 — prévisions Connecté, démo étendue, visuels
- **Connecteurs SAP et Divalto non développés** : seule la page de présentation et la liste d'attente existent. Leur statut reste « En préparation » tant qu'un connecteur n'a pas été testé sur un vrai système.
- **Marques** : SAP et Divalto sont cités comme exemples d'ERP, sans logo ni partenariat ; à faire relire par un juriste avant toute communication commerciale.
- **Données de démonstration** : le jeu étendu (55 entreprises fictives, 48 sources) est synthétique et signalé « démo » partout ; les chiffres clés de l'accueil sont aussi marqués « démo ». Aucune donnée réelle.
- **Évaluation ML (63 sources synthétiques)** : critère 2 non atteint pour le **niveau 0 à 1 semaine** (couverture 92 % : fourchette trop large). Le ML est entre 74 et 81 % à tous les horizons.
- **Règles commerciales « À VALIDER »** : Connecté ouvert à tous, frais de mise en service à l'activation du connecteur (voir DECISIONS).
- Tests visuels Playwright : les captures de référence dépendent du moteur de rendu (macOS, Chromium mobile) ; à régénérer sur la CI si elle tourne sous Linux.

## 12. Chuti, l'assistant IA (complément n° 6)
- **Conditions du fournisseur d'IA** : les questions, masquées, et les extraits de la base de connaissances sont envoyés à Google (API Gemini). Selon les conditions de Google, les contenus envoyés avec une clé de l'**offre gratuite** peuvent servir à améliorer ses produits et être relus par des humains. Ce n'est pas le cas sur l'offre payante. **Avant l'ouverture au public**, passer la clé sur l'offre payante et faire vérifier les conditions du moment par un juriste. Le sous-traitant est à inscrire au registre RGPD.
- **Quota du fournisseur** : pendant les tests, la clé actuelle a atteint sa limite de débit (erreur 429) au bout d'une douzaine d'appels. Chuti est alors passé en mode simplifié comme prévu. La latence de Google varie aussi : un second tour a parfois dépassé 20 s, avec le même repli. Dimensionner le quota avant l'ouverture.
- **Base de connaissances « à valider »** : 5 articles écrits pour ce chantier attendent une relecture métier et juridique (Chuti et vos données, documents et registre, connecteur ERP et API, formules et frais, règles et limites). Ils sont marqués dans `/admin/agent`. Les réponses restent prudentes, mais leur formulation n'est pas validée.
- **Évaluation avec le modèle** : la CI ne lance l'évaluation qu'en mode simplifié. Avec le vrai modèle, seuls quelques cas ont été lancés (tarifs, isolement) avant d'atteindre le quota. Lancer `npm run agent:eval -- --llm` sur une clé payante avant l'ouverture.
- **Intégrations non réalisées** :
  - envoi de photo dans la conversation (réglage présent mais inactif) ;
  - dictée vocale par l'API du navigateur seulement (désactivée par défaut : selon le navigateur, l'audio peut être traité par son éditeur) ;
  - pas de réponse vocale ;
  - pas de transfert en direct vers un humain : le formulaire crée un ticket et envoie un e-mail à `SUPPORT_EMAIL` ;
  - pas de langue autre que le français ;
  - pas d'action sur l'abonnement, le paiement ou les données personnelles (volontairement).
- **Refus par expressions régulières** : ils couvrent les formulations courantes, pas toutes. Un détournement très original peut passer jusqu'au modèle. Le prompt système, l'isolement des outils par organisation et les filtres de sortie restent alors les protections.
- **Textes juridiques** : les paragraphes Chuti des CGU et de la politique de confidentialité ne sont ajoutés automatiquement qu'aux textes qui n'en parlent pas encore. Les relire dans `/admin/textes` en production.
