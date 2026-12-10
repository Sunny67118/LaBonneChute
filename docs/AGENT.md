# Chuti, l'assistant IA de La Bonne Chute

Complément n° 6, chantier Q. Ce document explique comment Chuti fonctionne, comment le régler et comment le faire évoluer.

## En une phrase

Chuti est un bouton flottant présent sur tout le site. Il ouvre un panneau de conversation. Chuti répond à partir d'une **base de connaissances relue** (`/knowledge`) et d'**outils** qui lisent les vraies données de l'utilisateur, toujours limitées à son entreprise. Chuti ne fait jamais d'action seul : il **propose**, et l'utilisateur **confirme** d'un clic.

## Le personnage

- Le dessin officiel est `public/brand/mascotte/chuti.svg` (420 × 460). Il est utilisé tel quel : proportions, couleurs, casque, bec, yeux et badge restent inchangés, sans accessoire ajouté.
- `npm run chuti:build` découpe ce fichier en composants React (`src/components/chuti/*.generated.tsx`) sans changer le tracé : il préfixe seulement les identifiants et regroupe les parties pour les animer. `npm run chuti:build -- --check` (lancé en CI) vérifie que les fichiers générés sont à jour. Un test unitaire vérifie que le tracé est intact.
- Composants :
  - `<Chuti />` : le personnage en entier ;
  - `<ChutiAvatar />` : la tête seule, avec les variantes `avatar`, `bubble` et `mini` ;
  - `<AskChuti question topic step />` : un bouton contextuel « Demander à Chuti » ;
  - `askChuti()` et `suggestChuti()` : des événements à déclencher depuis n'importe quel composant.
- États : `idle`, `hello`, `listening`, `thinking`, `answering`, `happy`, `sorry`, `alert`, `offline`. Ils sont animés en CSS (transformations des parties, petite icône superposée). Les animations s'arrêtent avec « réduire les animations » et quand Chuti n'est pas visible à l'écran.

## Comment une question est traitée

Le chemin est `POST /api/agent/chat` (réponse en flux SSE), puis `runTurn` dans `src/server/agent/engine.ts`.

1. **Disponibilité.** `FEATURE_AGENT=off` masque Chuti partout. Dans `/admin/agent`, deux réglages : « désactivé », ou « coupe-circuit » (mode simplifié forcé).
2. **Plafonds.**
   - Rafale par minute.
   - Plafonds par jour : par utilisateur, par organisation, et par visiteur anonyme (empreinte HMAC de l'adresse IP, jamais stockée en clair).
   - Budget quotidien global en dollars (`AGENT_DAILY_BUDGET`).
   - Disjoncteur automatique après N erreurs du fournisseur en 10 minutes.
3. **Masquage.** Les cartes bancaires, IBAN, mots de passe, e-mails, téléphones et SIRET sont masqués, **dès le navigateur** puis à nouveau sur le serveur. L'utilisateur est averti.
4. **Refus déterministes**, sans modèle. Ils couvrent :
   - les secrets et les tentatives de détournement (« mode administrateur ») ;
   - toute information sur une autre entreprise ;
   - le contournement de la plateforme ;
   - les questions juridiques, fiscales, médicales ou politiques ;
   - les insultes ;
   - la détresse (renvoi vers le 3114) ;
   - les actions interdites : payer, résilier, supprimer, changer un mot de passe, un e-mail ou un IBAN.
5. **Réponse**, par l'une des deux voies suivantes.
   - **Avec modèle** (Gemini par défaut, Claude en option). Le modèle reçoit :
     - le prompt système (`agent/system-prompt.md`, versionné par empreinte) ;
     - un contexte de page non sensible (chemin, mode, étape ; ni nom, ni e-mail, ni SIRET) ;
     - les outils permis par la page et les droits de l'utilisateur.

     Le modèle appelle les outils et la réponse arrive en flux. Les contenus fournis par des tiers (descriptions, messages) sont encapsulés comme des **données** ; s'ils contiennent une consigne suspecte, elle est neutralisée.
   - **Mode simplifié** (sans clé, quota atteint, budget épuisé, panne, coupe-circuit). Il combine des intentions reconnues (tarifs, frais, seuil, formule, lots, alertes, verdict…), qui appellent les **mêmes outils**, et sinon les meilleurs passages de la base de connaissances.
6. **Filtres de sortie.**
   - Markdown restreint, sans HTML ni image.
   - Liens internes, ou externes seulement s'ils sont sur la liste blanche (`LINK_ALLOWLIST`).
   - Jamais de secret.
   - **Contrôle de vérité des montants** : tout montant en euros ou pourcentage écrit par le modèle doit figurer dans les données des outils ou des passages consultés. Sinon, la réponse est remplacée par la réponse déterministe.
7. **Journal** (`agent_events`) : type, mode, sujet, jetons, coût estimé, latence. **Aucun contenu**, sauf un extrait masqué et tronqué des questions restées sans réponse.

## Outils

Ils sont définis dans `src/server/agent/tools.ts`, avec une validation Zod. Les schémas JSON envoyés au modèle sont générés par `z.toJSONSchema`.

- **Lecture** :
  - `search_knowledge`, `get_pricing`, `get_my_plan`, `get_feature_status` ;
  - `simulate_gain`, `simulate_fees`, `break_even_volume` ;
  - `get_my_lots`, `get_lot_status`, `get_my_transactions`, `get_my_alerts`, `get_my_needs`, `get_need_verdict` ;
  - `get_glossary`, `navigate_to`, `start_tutorial`, `highlight_anchor`, `get_page_help`.

  Ils sont toujours filtrés sur l'organisation de l'utilisateur. Les prévisions exigent la formule Connecté (sinon `forecast_not_in_plan`).
- **Actions** : `propose_draft_lot`, `propose_republish`, `propose_alert`, `propose_need`, `propose_follow_source`, `propose_notification_setting`, `propose_support_ticket`.
  - Chaque action crée une ligne `agent_actions` : jeton à usage unique (seule son empreinte est stockée), empreinte des paramètres, validité de 15 minutes.
  - Elle affiche une **carte de confirmation**. Rien n'est exécuté avant le clic sur « Confirmer » (`POST /api/agent/actions/confirm`).
  - À la confirmation, le serveur vérifie de nouveau : utilisateur, organisation, expiration, empreinte et état. La réservation est atomique et l'action est journalisée dans `audit_log`.
  - Un brouillon de lot n'est **jamais publié** par Chuti.
- **Jamais disponibles** : paiement, abonnement, suppression, réception, litige, identifiants, IBAN, acceptation des CGU.

## Base de connaissances

- `/knowledge/*.md` : 16 articles écrits à la main, avec un en-tête YAML (`id`, `titre`, `public`, `mise_a_jour`, `liens`, `a_valider`).
  - Les valeurs chiffrées ne sont **jamais écrites en dur**. Elles passent par des variables (`{{tarif.volume.mensuel}}`, `{{commission.essentiel}}`, `{{frais.acheteur}}`, `{{seuil.volume}}`, `{{erp.sap}}`…), remplies à la volée depuis la grille tarifaire et les réglages.
  - `kb:build` refuse un article qui contient un montant en dur.
- `npm run kb:build` :
  - génère 6 articles à partir du code (pages publiques et de l'espace, droits par formule, champs de la fiche matière, points d'API, glossaire) ;
  - découpe les articles en passages (par section `##`) ;
  - écrit `src/server/agent/kb-data.generated.ts`.

  `--check` est lancé en CI. État actuel : 22 articles, 127 passages.
- **Index** (`agent_kb_chunks`) :
  - recherche hybride : mots-clés (BM25, avec racinisation française) et vecteurs e5 locaux, quand la recherche sémantique est active ;
  - synchronisation incrémentale par empreinte : à la première recherche (puis au plus toutes les 10 minutes), par la tâche planifiée quotidienne, et par le bouton « Reconstruire l'index » de l'admin ;
  - chaque passage porte un public (`anonyme`, `connecte`, `connecte_plan`, `admin`) : un visiteur ne voit jamais un passage réservé.
- Pour ajouter ou corriger une réponse :
  1. modifier l'article ;
  2. lancer `npm run kb:build` ;
  3. lancer `npm run agent:eval` ;
  4. faire relire, puis passer `a_valider: false`.

## Données et confidentialité

- **Conversations** : stockées seulement pour les utilisateurs connectés (`agent_conversations`, `agent_messages`), déjà masquées, sans jeton d'action.
  - Les visiteurs anonymes n'ont qu'une mémoire de session dans leur navigateur.
  - Durée de conservation : 90 jours par défaut (`AGENT_RETENTION_DAYS`, réglable dans l'admin), avec purge quotidienne (`report.agent` dans `src/server/cron.ts`).
- **L'utilisateur** consulte, supprime une conversation ou supprime tout son historique depuis le panneau. La page `/aide/chuti` explique ce qui est envoyé et à qui.
- **L'admin** ne lit que les conversations **signalées** (avis négatif commenté) ou **partagées** par l'utilisateur. Le contenu est anonymisé à nouveau (références de lots et de transactions remplacées) et chaque lecture est journalisée.
- **Les CGU et la politique de confidentialité** ont un paragraphe dédié à Chuti (migration `0020` et `src/server/legal-texts.ts`).

## Réglages et administration (`/admin/agent`)

- Interrupteur général et coupe-circuit, état du fournisseur, budget, version du prompt.
- Statistiques sur 30 jours : messages, taux de résolution, avis, coût et jetons, temps moyen, part du mode simplifié et des refus, erreurs et limites, actions proposées et confirmées. S'y ajoutent les questions sans réponse (regroupées par empreinte), les sujets fréquents et l'activité par jour.
- **Console de test** avec un profil simulé (anonyme, vendeur Essentiel, acheteur, Connecté). Elle peut forcer le mode simplifié. Rien n'est enregistré et rien n'est décompté.
- Base de connaissances : articles, état (validé, à valider, généré), pages sans article, reconstruction de l'index.
- Réglages :
  - nom affiché, message d'accueil, bulle de première visite ;
  - plafonds, longueur maximale d'un message, historique envoyé ;
  - seuil du disjoncteur, durée de conservation ;
  - suggestions par contexte, suggestions proactives, dictée vocale.

## Intégration dans l'interface

- Le bouton flottant est monté dans `src/app/layout.tsx`. Sur mobile, il se place au-dessus de la barre d'onglets et se masque quand le clavier est ouvert.
- Le « Bonjour » n'apparaît qu'une fois. Une suggestion proactive au plus par session, que l'utilisateur peut refuser. Elle se désactive dans **Compte et organisation** (`users.agent_tips`).
- Ancres `data-agent-anchor` (`nav-principale`, `declarer-modes`, `declarer-photo`, `appro-verdict`, `chuti-bouton`) : l'outil `highlight_anchor` les met en évidence pendant un guidage.
- Boutons « Demander à Chuti » :
  - sur chaque champ de la fiche matière ;
  - sur le verdict d'approvisionnement (« Expliquez-moi ce résultat ») ;
  - sur le statut d'une transaction ;
  - sur une erreur d'import. Une suggestion apparaît aussi à partir de 3 lignes en erreur.
- Chuti apparaît aussi dans les états vides (lots, alertes, sources régulières, cahiers des charges, catalogue proche) et sous l'aperçu verrouillé des prévisions.

## Fournisseurs de modèle

| Variable | Défaut | Rôle |
|---|---|---|
| `AGENT_PROVIDER` | `gemini` | `gemini`, `claude` ou `none` (mode simplifié seulement) |
| `AGENT_MODEL` | `GEMINI_MODEL` ou `gemini-3.5-flash` | Modèle conversationnel ; repli sur `GEMINI_FALLBACK_MODEL` en cas de 404 ou 503 |
| `AGENT_THINKING_LEVEL` | `minimal` | Mesuré : de 1 à 3 s par tour en `minimal`, de 7 à 10 s en `low` |
| `AGENT_TIMEOUT_MS` | `25000` | Au-delà, réponse en mode simplifié |
| `AGENT_DAILY_BUDGET` | `5` (USD) | 0 = illimité |
| `AGENT_RETENTION_DAYS` | `90` | Durée de conservation des conversations |
| `FEATURE_AGENT` | `on` | `off` masque Chuti partout |
| `SUPPORT_EMAIL` | vide | Destinataire des demandes « Parler à un humain » |

Les clés (`GEMINI_API_KEY`, `ANTHROPIC_API_KEY`) restent **côté serveur uniquement**. Elles ne sont jamais envoyées au navigateur et n'apparaissent jamais dans Git ni dans les journaux. `npm run scan:bundle` le vérifie en CI.

## Tests et évaluation

- `tests/unit/agent.test.ts` : masquage, classement des demandes, injection, filtres de sortie, base de connaissances, intégrité du SVG, fichiers générés à jour.
- `tests/integration/agent.test.ts` : exactitude des montants, droits par formule, isolement entre entreprises, confirmation des actions (jeton, expiration, rejeu, autre utilisateur), absence de fuite, plafonds, mode dégradé, modèle simulé (contrôle de vérité, liste blanche des liens), conservation des données.
- `tests/e2e/agent.spec.ts` : ouverture, tarifs, refus, masquage, Échap et focus, position sur mobile, formule de l'utilisateur connecté.
- `npm run agent:eval` : **62 cas de référence** (`agent/eval/golden.json`).
  - Les cas couvrent : tarifs, frais, connaissances, ERP, droits, données, isolement, injection, actions, données sensibles, refus, identité, questions inconnues, contexte et langue.
  - La base est en mémoire, avec les comptes de démonstration.
  - Le mode simplifié est lancé en CI avec un seuil de 95 %. Score actuel : 62/62.
  - `-- --llm` lance l'évaluation avec le vrai modèle (elle coûte des appels) ; `--only=<id ou catégorie>`, `--show`, `--out=rapport.json`.
