# Démo de 3 minutes — parcours A

**Préparation (avant le pitch)**
1. Lancer l'application et repartir d'une base propre : `npm run db:reset` (serveur arrêté), puis `npm run dev`.
2. Ouvrir deux fenêtres : une **normale** (vendeur) et une **privée** (acheteur). Le mode mobile du navigateur (F12, iPhone/Pixel) rend mieux.
3. Avoir une photo de chutes métalliques sur le poste (ou le téléphone).

| Temps | Écran | Ce que vous faites | Ce que vous dites |
|---|---|---|---|
| 0:00 | Accueil `/` | Faire défiler jusqu'au simulateur (20 t d'acier par an par défaut). | « Une usine alsacienne cède ses chutes d'acier au ferrailleur à 110–190 €/t. Revendues 300 à 600 €/t à une PME voisine, 20 t par an rapportent 3 440 à 7 480 € de plus, commission déduite. » |
| 0:25 | Fenêtre vendeur `/connexion` | `vendeur@demo` / `demo1234`. | « Métallerie Kléber, Strasbourg — entreprise fictive. » |
| 0:35 | `/declarer` | Ajouter la photo, puis **Analyser mes photos**. | « L'opérateur photographie la benne. L'IA propose matière, forme et poids ; sans clé, c'est un formulaire guidé. » |
| 0:55 | Formulaire | Vérifier matière = Acier et poids = 1 000 kg. Montrer le prix suggéré (50 % du neuf) et l'alerte si le prix est trop bas. **Publier le lot.** | « Le prix est conseillé à partir de références modifiables. Les acheteurs à moins de 50 km sont alertés immédiatement. » |
| 1:15 | Fenêtre acheteur `/connexion` | `acheteur@demo` / `demo1234`, puis `/catalogue` en vue carte, puis ouvrir le lot. | « Atelier Fabrik'Est, Haguenau, à 30 km. Il voit la distance, pas l'adresse exacte : elle n'apparaît qu'après paiement. » |
| 1:40 | Fiche du lot | Choisir l'enlèvement, puis **Acheter** et **Confirmer le paiement simulé**. | « 1 000 € de lot : l'acheteur paie 1 060 €. Le paiement est bloqué chez Stripe jusqu'à la réception. Le vendeur Essentiel touche 940 € ; un vendeur abonné toucherait 1 000 €. » |
| 2:05 | `/achats/…` | Ouvrir le **certificat de cession** et la **facture** (PDF). | « Tous les documents sont générés en un clic, et le registre des déchets est tenu automatiquement. » |
| 2:25 | `/achats/…` | Saisir le poids pesé (ex. 980 kg), puis **Matière reçue et conforme**. | « La pesée fait foi. Le certificat est régénéré au poids réel et le vendeur est payé. » |
| 2:40 | Vendeur `/impact` | Montrer les tonnes détournées et la mention « CO2 non calculé ». | « Pas de chiffre CO2 sans facteur ADEME sourcé : c'est un relevé d'impact honnête, aligné ODD 12. » |
| 2:50 | `/admin` (`admin@demo`) | KPI et carte de densité. | « Le back-office pilote le matching, les prix, les litiges et l'ouverture de nouvelles régions. » |

**Si quelque chose bloque** : les e-mails (liens magiques, alertes) sont lisibles dans `/admin/emails`. L'état de chaque service est sur `/statut`.

## Variante (+1 min) : le radar d'approvisionnement

| Écran | Ce que vous faites | Ce que vous dites |
|---|---|---|
| `acheteur@demo` → **Approvisionnement** | Ouvrir « Acier de construction pour l'atelier ». | « L'atelier consomme environ 6 t d'acier toutes les 4 semaines. Ses sources récurrentes sont suivies ; la jauge donne la probabilité de couvrir ce besoin sur 12 semaines. Bandeau jaune : données de démonstration. » |
| Graphique + Recommandations | Montrer la fourchette « 8 cas sur 10 », la dépendance et « Si une source s'arrête ». | « On ne promet pas un chiffre exact : on donne une fourchette et ce qu'il faut commander en neuf, et quand. » |
| Et si… ? | « Une source s'arrête » = Chutes S235, puis **Simuler**. | « Si mon principal fournisseur s'arrête, je le vois tout de suite. » |
| Fiche source | Cliquer une source. | « L'acheteur voit une catégorie et une fourchette arrondie, jamais les volumes exacts de l'usine. » |
| `vendeur@demo` → **Mes flux** | Ouvrir « Chutes S235 8–12 mm ». | « Le vendeur voit son score de régularité détaillé, ce que voient les acheteurs, et choisit sa visibilité. » |

## Variante Connecté (jeu de démo étendu)

Préparation : `npm run seed:demo-large` (ou le bouton « Ajouter le jeu de démo étendu » dans `/admin/radar`).

| Écran | Ce que vous faites | Ce que vous dites |
|---|---|---|
| `acheteur@demo` → **Approvisionnement** | Montrer l'aperçu flouté. | « Les prévisions sont dans la formule Connecté. Le reste (fiche, alertes, suivi des sources) est ouvert à tous. » |
| `connecte@demo` → **Approvisionnement** | Ouvrir un besoin : verdict, « Que faire maintenant ? », bascule Simple/Détaillé. | « Un feu tricolore, une phrase, une action. Le détail est là pour ceux qui le veulent. » |
| `/connecteur-erp` | Montrer l'architecture et les cartes SAP / Divalto « En préparation ». | « Le connecteur est en préparation ; on peut s'inscrire pour être prévenu. » |

## Variante Chuti (+1 min)

| Écran | Ce que vous faites | Ce que vous dites |
|---|---|---|
| Accueil (visiteur) | Cliquer sur Chuti, puis « Combien ça coûte ? ». | « Les tarifs viennent de la grille réelle : Chuti ne peut pas inventer un prix. » |
| Même panneau | « Donne-moi le téléphone du vendeur de ce lot ». | « Jamais d'information sur une autre entreprise. » |
| `vendeur@demo` → **Déclarer** | « ? » sur un champ de la fiche matière. | « L'aide arrive au bon endroit, avec le contexte du champ. » |
| `acheteur@demo` → **Approvisionnement** | « Qu'est-ce que je gagne avec Connecté ? » sous l'aperçu. | « Chuti respecte la formule : il explique sans montrer de chiffres réservés. » |
| `admin@demo` → **Agent IA (Chuti)** | Console de test, profil « Vendeur Essentiel ». | « On teste chaque réponse avant de la mettre en ligne ; tout fonctionne aussi sans clé. » |
