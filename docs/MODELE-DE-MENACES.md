# Modèle de menaces — La Bonne Chute

Méthode : liste des acteurs, des actifs et des scénarios, avec les parades en place. Mis à jour le 9 décembre 2026.

## Acteurs

| Acteur | Motivation | Capacités |
|---|---|---|
| Concurrent ou curieux | Récupérer coordonnées, prix ou volumes d'autres entreprises | Compte gratuit, scripts |
| Fraudeur | Se faire payer sans livrer, payer avec une carte volée, usurper un vendeur | Comptes multiples, hameçonnage |
| Attaquant opportuniste | Bourrage d'identifiants, robots, exploitation de failles connues | Listes de mots de passe fuités, scanners |
| Intégrateur ERP malveillant ou compromis | Utiliser une clé API au-delà de son périmètre | Clé API valide |
| Utilisateur interne (admin) | Erreur ou abus de pouvoir | Accès back-office |
| Chaîne d'approvisionnement | Dépendance npm piégée, fuite de secret dans Git | Accès au dépôt et à la CI |

## Actifs

- **Fonds en séquestre** : paiements retenus jusqu'à la pesée.
- **Données d'entreprises** : adresse exacte, contacts, SIRET, volumes.
- **Documents à valeur juridique** : registre, certificats de cession, factures.
- **Secrets** : Stripe, Neon, Gemini, `APP_SECRET`, secrets de webhooks.
- **Comptes administrateurs.**
- **Photos** : elles peuvent révéler des lieux ou des personnes.

## Scénarios et parades

| # | Scénario | Parades |
|---|---|---|
| 1 | Bourrage d'identifiants sur `/connexion` | <ul><li>Limitation par IP et par e-mail</li><li>Verrouillage progressif (1 → 60 min)</li><li>Mots de passe de 12 caractères minimum, refusés s'ils figurent dans HIBP (k-anonymat)</li><li>TOTP proposé à tous</li></ul> |
| 2 | Énumération des comptes | <ul><li>Message unique pour tout échec de connexion</li><li>Lien magique : réponse identique, quota silencieux</li><li>Inscription : message neutre et e-mail au titulaire</li></ul> |
| 3 | Vol de session | <ul><li>Cookies `HttpOnly`, `Secure`, `SameSite=Lax`</li><li>Rotation à la connexion</li><li>Inactivité : 30 min admin, 14 jours utilisateur</li><li>« Se déconnecter de tous les appareils »</li><li>Sessions listées</li></ul> |
| 4 | Prise de contrôle d'un admin | <ul><li>TOTP obligatoire (hors `DEMO_MODE`)</li><li>Réauthentification pour les actions destructrices</li><li>Journal d'audit</li></ul> |
| 5 | IDOR : lire le lot brouillon, la transaction ou le document d'une autre entreprise | <ul><li>Filtre `organization_id` systématique côté serveur</li><li>UUID non devinables</li><li>Fichiers servis par URL signée HMAC à durée limitée</li><li>Tests d'accès croisé (`tests/security`, `tests/e2e/security.spec.ts`)</li></ul> |
| 6 | XSS par un message, un nom ou une réaction | <ul><li>Rendu texte React (échappement)</li><li>Aucun HTML utilisateur</li><li>CSP à nonce sans `unsafe-inline` pour les scripts</li><li>Réactions limitées à une liste blanche d'emoji</li></ul> |
| 7 | CSRF | <ul><li>Server Actions (vérification d'origine intégrée à Next.js)</li><li>Contrôle `Origin` sur les routes `/api` appelées par l'interface</li><li>`SameSite=Lax`</li></ul> |
| 8 | SSRF via une URL de webhook | <ul><li>HTTPS obligatoire</li><li>Refus des adresses privées, de bouclage, lien-local et métadonnées cloud</li><li>Contrôle à l'enregistrement **et** à chaque envoi (DNS rebinding)</li><li>Redirections refusées</li><li>Liste blanche des hôtes pour les appels de la plateforme</li></ul> |
| 9 | Fichier piégé (faux JPEG, SVG à script, EXIF GPS) | <ul><li>Type vérifié par octets magiques</li><li>Liste blanche JPEG, PNG, WebP, HEIC</li><li>Taille et nombre limités</li><li>Ré-encodage systématique</li><li>Métadonnées supprimées</li><li>Aucun SVG utilisateur</li><li>Noms de fichiers générés</li></ul> |
| 10 | Clé API volée ou trop large | <ul><li>Clé hachée, affichée une seule fois</li><li>Portées par clé</li><li>120 requêtes/min par clé</li><li>Journal des appels</li><li>Révocation immédiate</li><li>Suspension automatique en cas de descente de formule</li></ul> |
| 11 | Webhook Stripe forgé ou rejoué | <ul><li>Signature vérifiée</li><li>Idempotence (`processed_webhook_events`)</li></ul> |
| 12 | Fraude au paiement ou à la livraison | <ul><li>Séquestre jusqu'à la pesée</li><li>Litiges arbitrés</li><li>Stripe Connect (KYC)</li><li>Aucune donnée de carte chez nous</li></ul> |
| 13 | Injection de consignes par une photo (texte écrit sur l'image) | <ul><li>Consigne système explicite</li><li>Sortie bornée par un schéma JSON validé par Zod</li><li>Aucun lien ni HTML accepté</li><li>Validation humaine de chaque champ</li></ul> |
| 14 | Fuite de secret dans Git ou dans le bundle client | <ul><li>`.gitignore` strict</li><li>gitleaks en pre-commit et en CI (historique complet)</li><li>Analyse de `.next/static`</li><li>Variables serveur sans `NEXT_PUBLIC_`</li><li>Journaux masqués</li></ul> |
| 15 | Dépendance compromise | <ul><li>Fichier de verrouillage</li><li>`npm audit` en CI</li><li>Dependabot</li><li>CodeQL</li></ul> |
| 16 | Abus de l'analyse IA (coûts) | <ul><li>Quotas par organisation et plafond global</li><li>Cache par empreinte des photos</li><li>Compteur de coûts dans l'admin</li></ul> |
| 17 | Collecte de coordonnées via le profil public (contournement de la plateforme) | <ul><li>Liste blanche de champs (ville et région seulement)</li><li>Test : ni adresse, ni e-mail, ni téléphone, ni SIRET, ni GPS</li><li>Auteurs d'avis anonymisés</li><li>120 requêtes/min par IP</li></ul> |
| 18 | Réactions détournées (texte libre, HTML, lecture d'un fil tiers) | <ul><li>Liste blanche d'emoji côté serveur</li><li>Longueur bornée en base</li><li>Contrôle de participation au fil en lecture et en écriture</li><li>Limitation de débit</li></ul> |

## Risques résiduels acceptés

- **Styles en ligne :** `style-src 'unsafe-inline'` reste nécessaire pour les attributs `style=""` (jauges, graphiques). Le risque est limité : aucun HTML utilisateur n'est rendu.
- **Données Gemini :** les photos sont traitées par Google (Gemini). Les conditions de l'offre choisie doivent être vérifiées (voir `LIMITES.md`).
- **Comptes de démonstration actifs** tant que `DEMO_MODE=true` (voir la checklist de `SECURITY.md`).
- **Comptes sans mot de passe** (lien magique seul) : ils se réauthentifient par TOTP s'il est activé. Sinon, la page de réauthentification demande un mot de passe à définir.
