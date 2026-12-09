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
