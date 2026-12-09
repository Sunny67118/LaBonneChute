# Politique de sécurité — La Bonne Chute

## Signaler une vulnérabilité

Ne publiez pas de ticket public. Écrivez au contact indiqué dans [`/.well-known/security.txt`](public/.well-known/security.txt) ou par la page « Sécurité » du site (`/securite`).

- Accusé de réception sous **72 h**.
- Correctif des failles critiques sous **14 jours**.
- Merci de ne pas accéder aux données d'autres utilisateurs, de ne pas dégrader le service et de nous laisser le temps de corriger avant toute divulgation.

## Dépôt Git

- **Le dépôt doit être privé.** Au 9 décembre 2026, il est **public** : voir `docs/AUDIT-SECRETS.md`. Pour le passer en privé : *Settings → General → Danger zone → Change visibility*.
- **Aucun secret dans Git.**
  - Seul `.env.example` est versionné, avec des valeurs vides.
  - Les vraies valeurs vivent dans les variables d'environnement Vercel, ou dans `.env.local` en local (non versionné).
- **Protections :**
  - hook pre-commit `scripts/git-hooks/pre-commit` (gitleaks, sinon `scripts/scan-secrets.mjs`), activé automatiquement par `npm install` ;
  - CI : gitleaks sur tout l'historique, `npm audit`, analyse du bundle client (`npm run scan:bundle`), `npm run test:security` ;
  - CodeQL et Dependabot.
- **À activer dans GitHub** (par le propriétaire) : *Settings → Code security* :
  1. **Secret scanning** : activer.
  2. **Push protection** : activer (bloque un push contenant un secret reconnu).
  3. **Dependabot alerts** et **Dependabot security updates** : activer.
  4. **Code scanning** : le workflow CodeQL est déjà fourni.
  5. *Settings → Branches* : protéger `main`. Exiger les checks `secrets`, `check` et `e2e`, et interdire le force-push.

## Secrets : où ils vivent, comment les faire tourner

| Secret | Où | Rotation |
|---|---|---|
| `APP_SECRET` | Vercel (serveur) | Générer 32+ caractères aléatoires (`openssl rand -base64 48`), remplacer dans Vercel, redéployer. Toutes les sessions et URL signées sont invalidées. |
| `DATABASE_URL` (Neon) | Vercel (serveur) | Console Neon → *Roles* → *Reset password*, puis mettre à jour Vercel. |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Vercel (serveur) | Dashboard Stripe → *Developers → API keys → Roll key*, puis *Webhooks → Roll secret*. |
| `GEMINI_API_KEY` | Vercel (serveur) + `.env.local` | Google AI Studio → *API keys* : créer une nouvelle clé, la renseigner, puis **supprimer l'ancienne**. |
| `ANTHROPIC_API_KEY`, `RESEND_API_KEY` | Vercel (serveur) | Console du fournisseur : révoquer puis recréer. |
| `SUPABASE_SERVICE_ROLE_KEY` | Vercel (serveur) | Supabase → *Settings → API → Reset*. |
| `CRON_SECRET` | Vercel (serveur) | Nouvelle valeur aléatoire. |

**Règles :**
- Jamais de préfixe `NEXT_PUBLIC_` sur un secret.
- Jamais de secret dans un journal : les logs sont masqués automatiquement par `src/server/log.ts`.
- **Si un secret a fuité** (commit, capture, chat) : le **révoquer d'abord**, puis nettoyer l'historique avec `git filter-repo` si nécessaire.

## Mesures applicatives (résumé)

Le détail figure dans `docs/MODELE-DE-MENACES.md`.

- **En-têtes HTTP :** CSP à nonce, HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` (caméra limitée à notre origine), `frame-ancestors 'none'`.
- **Authentification :**
  - mots de passe de 12 caractères minimum, vérifiés contre les mots de passe compromis (k-anonymat, HIBP) ;
  - limitation de débit et verrouillage progressif ;
  - messages identiques que le compte existe ou non ;
  - cookies `HttpOnly` + `Secure` + `SameSite` ;
  - rotation de session ;
  - « Se déconnecter de tous les appareils » ;
  - TOTP obligatoire pour les administrateurs ;
  - expiration par inactivité de l'admin (30 min) ;
  - réauthentification pour les actions sensibles.
- **Contrôle d'accès :**
  - vérification serveur sur chaque action ;
  - identifiants UUID non devinables ;
  - tests d'accès croisé entre organisations (`tests/security`).
- **Entrées et sorties :**
  - validation Zod ;
  - rendu texte uniquement (pas de HTML brut) ;
  - réactions limitées à une liste blanche d'emoji ;
  - liste blanche d'hôtes sortants (SSRF) ;
  - refus des adresses privées pour les webhooks utilisateurs.
- **Photos :**
  - type vérifié par les octets magiques ;
  - liste blanche JPEG/PNG/WebP/HEIC ;
  - taille et nombre limités ;
  - ré-encodage systématique ;
  - suppression des métadonnées EXIF/GPS ;
  - aucun SVG utilisateur ;
  - noms générés côté serveur.
- **API publique :**
  - clés hachées, affichées une seule fois ;
  - portées ;
  - limitation de débit ;
  - webhooks sortants signés HMAC avec horodatage ;
  - webhooks Stripe vérifiés par signature et idempotents.

## Checklist de mise en production officielle

- [ ] Dépôt GitHub **privé**, protection de `main`, Secret scanning et Push protection activés.
- [ ] **Avant la mise en production officielle : passer `DEMO_MODE=false`, supprimer les comptes de démo, créer le premier administrateur avec `npm run create-admin` (mot de passe généré, jamais codé en dur).**
- [ ] Variables Vercel (Production) renseignées :
  - `APP_SECRET` (aléatoire, 32 caractères ou plus) et `DATABASE_URL` ;
  - `AUTO_MIGRATE=true` ;
  - `AUTO_SEED=false` ;
  - `NEXT_PUBLIC_APP_URL` (URL https canonique) ;
  - `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` ;
  - `GEMINI_API_KEY`, `GEMINI_MODEL`, `AI_PROVIDER` ;
  - `RESEND_API_KEY`, `EMAIL_FROM`, `CRON_SECRET`.
- [ ] Clé Gemini **régénérée** (l'actuelle a transité par une conversation). Offre Gemini **payante** dont les données ne servent pas à l'entraînement (voir `LIMITES.md`).
- [ ] Webhook Stripe configuré vers `/api/webhooks/stripe` avec les événements :
  - `checkout.session.completed` ;
  - `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted` ;
  - `invoice.paid`, `invoice.payment_failed`.
- [ ] Base : rôle applicatif sans droits superutilisateur, sauvegardes automatiques Neon activées (point de restauration de 7 jours ou plus), accès réseau restreint si possible.
- [ ] Si Supabase est utilisé : RLS activée (`supabase/migrations/0002_rls.sql`), bucket **privé**, clé `service_role` uniquement côté serveur.
- [ ] Contact réel renseigné dans `public/.well-known/security.txt`.
- [ ] Tous les administrateurs ont activé la double authentification (TOTP).
- [ ] `npm run test:security` et `npm run scan:bundle` passent sur le build de production.
