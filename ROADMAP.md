# Feuille de route

## Phase 0 — Pilote Alsace (maintenant)
- [x] MVP complet : déclaration photo/QR, import Excel/CSV, API v1 et webhooks, catalogue géolocalisé, alertes, paiement sécurisé, documents PDF, registre, certificat d'impact, litiges, back-office.
- [ ] Valider avec un juriste : qualification déchet / sous-produit, modèles de documents, CGU (voir LIMITES.md).
- [ ] Saisir les facteurs d'émission ADEME sourcés et compléter les prix de référence (inox, cuivre, aluminium).
- [ ] Brancher Stripe (mode test, puis production), Resend et Claude ; déployer sur Vercel + Supabase.
- [ ] Matching assisté (`/admin/matching`) avec 10 à 20 usines pilotes ; mesurer le délai de vente et le taux de lots vendus.

## Phase 1 — Industrialisation (années 1–2)
- Connecteur Trackdéchets réel (mode `api`), facultatif, pour les vendeurs qui le souhaitent.
- Connecteur ERP/MES prioritaire : **choix à faire** selon les pilotes (Sage X3, Divalto, SAP Business One… à confirmer). L'API v1 et les webhooks constituent la base.
- Transporteur partenaire réel derrière l'interface `CarrierProvider`.
- Ajustement automatique du prix selon la pesée réelle (si les pilotes le demandent).
- Notifications push (Web Push) et mode hors ligne de la déclaration (file d'envoi locale).
- PostGIS et index spatiaux dès que le nombre de lots dépasse quelques dizaines de milliers.
- Audit d'accessibilité RGAA ; tests e2e des parcours B à E.

- Radar d'approvisionnement : mesurer la qualité des prévisions sur les flux réels des pilotes (au moins 6 mois), recalibrer les valeurs a priori par famille et la part captable.

> **Hors périmètre de cette version : les contrats-cadres** (réservation de volume, engagement de livraison ou d'achat, pénalités). Les prévisions restent informatives. À étudier avec un juriste si les pilotes le demandent, en s'appuyant sur le radar d'approvisionnement.

## Phase 2 — Expansion régionale (années 2–5)
- Ouverture d'une région par an, puis deux par an (`/admin/regions` : une région = une entrée).
- Rayons et grilles de prix par région.
- Tableau de bord RSE multi-sites pour les groupes industriels.
- Statistiques de marché (prix observés par matière) publiées de façon agrégée et anonymisée.
