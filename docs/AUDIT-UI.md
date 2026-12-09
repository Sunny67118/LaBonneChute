# Audit UI : état initial et plan de migration

Audit réalisé avant toute modification de la branche `feat/ui-refonte`. Le maxi prompt reste la référence fonctionnelle ; la refonte change l'interface, l'expérience et la navigation, **pas** le métier (paiement, documents, RLS, droits).

## 1. Constat

- **En-tête et navigation :**
  - Un seul en-tête plein (`bg-steel`).
  - Les liens vendeur et acheteur sont mélangés dans une barre horizontale qui défile sur mobile.
  - Il n'y a pas de barre d'onglets mobile.
- **Icônes :**
  - Des **emoji** servent d'icônes : 📷 🔔 👤 ⚙ 🔩 📄 ↔ ×, sur l'accueil, l'en-tête, les états vides, les documents et la déclaration.
  - `lucide-react` est installé mais n'est pas utilisé.
- **Thème :**
  - Couleurs pilotées par `prefers-color-scheme` uniquement, sans sélecteur.
  - Police système, cartes plates, aucune texture.
- **Lots :**
  - Les cartes du catalogue n'ont pas d'image quand la photo manque ; il n'y a qu'une pastille de matière.
  - La carte (Leaflet) est dans un onglet séparé.
- **Mouvement :** aucune animation, hormis le reflet des skeletons.
- **Composants :**
  - `src/components/ui.tsx` (Button, Card, Badge, Stat, Table…) est utilisé partout.
  - **On le conserve comme API** et on refait son style. Toutes les pages, y compris l'admin, héritent ainsi du nouveau design sans réécriture.

## 2. Routes : décision par route

Légende : **C** conservée · **D** déplacée dans `/app` (ancienne route → redirection 308) · **R** réécrite · **N** nouvelle · **S** supprimée.

### Public

| Route actuelle | Décision | Nouvelle route / remarque |
|---|---|---|
| `/` | R | Accueil : récit animé (hero, 5 scènes, comparateur, simulateur, formules…) |
| `/catalogue` | R | Liste et carte côte à côte, filtres collants, distance en curseur, favoris |
| `/catalogue/[id]` | R | Fiche lot : galerie, colonne d'achat collante, trajet, impact estimé, lots similaires. **L'URL reste `/catalogue/[id]`** (voir DECISIONS U3). |
| `/connexion` | R | Écran scindé ; comptes de démo dans un panneau repliable |
| `/inscription` + `/onboarding` | R | Stepper : Vous → Entreprise (SIRET) → Vendre / Acheter / Les deux → Confirmation |
| `/tarifs`, `/aide`, `/legal/[slug]`, `/statut`, `/hors-ligne`, `/suspendu`, `/verifier/[id]` | C | Nouveau style hérité ; emoji retirés |
| `/declarer/qr/[token]` | C | Le QR d'atelier redirige vers `/app/vendre/declarer` |
| `/auth/lien/[token]` | C | Inchangé |
| — | N | `/design` : documentation du design system (tokens, composants, mouvement) |

### Espace connecté (fusion vendeur + acheteur)

| Route actuelle | Décision | Nouvelle route |
|---|---|---|
| `/tableau-de-bord` | D, R | `/app`, qui redirige vers `/app/vendre` ou `/app/acheter` selon `users.last_mode` |
| `/declarer` | D, R | `/app/vendre/declarer` : stepper Photo → Vérification IA → Prix → Publier |
| `/lots`, `/lots/[id]` | D | `/app/vendre/lots`, `/app/vendre/lots/[id]` |
| `/ventes`, `/ventes/[id]` | D | `/app/vendre/ventes`, `/app/vendre/ventes/[id]` |
| `/import` | D | `/app/vendre/import` |
| `/integrations` | D | `/app/vendre/integrations` (clés API, webhooks) |
| `/qr-imprimer` | D | `/app/vendre/qr` |
| — | N | `/app/acheter/catalogue` : le même composant catalogue, dans le cadre de l'app |
| `/achats`, `/achats/[id]` | D | `/app/acheter/achats`, `/app/acheter/achats/[id]` |
| `/paiement/[id]` | D | `/app/acheter/paiement/[id]` |
| `/alertes` | D | `/app/acheter/alertes` |
| — | N | `/app/acheter/favoris` (nouvelle table `favorites`) |
| — | N | `/app/messages` : conversations regroupées par lot |
| `/documents` | D | `/app/documents` |
| `/impact` | D, R | `/app/impact` : compteurs, graphique cumulé, tampon |
| `/notifications` | D | `/app/notifications`, avec filtres Vendre / Acheter / Système |
| `/abonnement` | D, R | `/app/abonnement` : comparateur, simulateur de seuil, historique |
| `/parametres` | D | `/app/compte` : organisation, membres, thème, activation vente/achat, paiements, RGPD |

### Admin

`/admin/**` est conservé, avec une retouche légère : mêmes tokens, sous-navigation à icônes, moins de mouvement.

### API

Inchangée. Les routes API ne bougent pas.

## 3. Composants

| Composant | Décision |
|---|---|
| `ui.tsx` | **R (style)** : API conservée. Ajouts : `IconBadge`, `Kpi` (avec mini-courbe), `Segmented`, `Stepper`, `Timeline`, `EmptyState` illustré. |
| `declare-flow.tsx` | **R** : stepper en 4 étapes, scan IA animé, préremplissage en cascade, curseur de prix aimanté, comparateur en direct, brouillon automatique |
| `lots-map*.tsx` | **R** : marqueurs personnalisés par matière, cercle de rayon animé, carte de lot qui glisse au clic |
| `transaction-view.tsx` | **R** : timeline animée, cadenas paiement retenu ou libéré, pile de documents |
| `savings-simulator.tsx` | **R** : barres animées, compteur |
| `status-badges.tsx`, `tx-list.tsx`, `message-thread.tsx`, `lot-photos.tsx`, `org-fields.tsx`, `import-wizard.tsx` | **C** : restylés, emoji remplacés par des icônes Lucide |
| — | **N** : `app-shell` (en-tête, sélecteur de mode, barre latérale, barre d'onglets mobile), `material-art` (illustrations SVG par matière et forme), `charts` (sparkline, aires, barres, anneau), `motion` (tokens), `lot-card`, `theme` |

## 4. Données

- **`users.last_mode`** (`sell` | `buy`) : préférence d'interface. La table `profiles` n'existe pas, `users` en tient lieu.
- **`favorites`** (organisation, lot).
- Thème (Système / Sombre / Clair) : cookie `lbc_theme`, sans donnée en base.
- **Seed :**
  - nouveau compte `mixte@demo` (vend de l'acier, achète du bois) ;
  - historique de ventes sur 12 mois (mini-courbes) ;
  - favoris, alertes, messages et notifications enrichis.

## 5. Ordre de migration (§ 7 du complément)

1. Design system : tokens, polices, mouvement, `ui.tsx` restylé, `/design`.
2. Layout `/app`, sélecteur de mode, redirections.
3. Tableaux de bord Vendre, Acheter et Vue d'ensemble.
4. Catalogue et fiche lot, avec la carte.
5. Parcours Déclarer.
6. Transaction, documents, impact.
7. Accueil public animé.
8. Inscription et connexion.
9. Admin (retouche).
10. Seed, tests (e2e, bascule, mouvement réduit, axe, visuel), Lighthouse en CI, documentation.
