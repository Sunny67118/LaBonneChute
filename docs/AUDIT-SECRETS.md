# Audit des secrets — dépôt La Bonne Chute

**Date :** 9 décembre 2026 · **Outil :** gitleaks 8.30.1 (règles par défaut + `.gitleaks.toml`), plus une recherche ciblée par expressions régulières.
**Périmètre :** l'historique Git complet (26 commits, toutes branches) et l'arbre de travail local.

> Ce document ne recopie **aucune** valeur trouvée.

## Résultat

| Zone | Résultat |
|---|---|
| Historique Git (26 commits) | **Aucun secret.** 2 alertes `curl-auth-header` dans `src/app/api/docs/route.ts` (lignes 19 et 22). Ce sont des faux positifs : un exemple factice `Bearer lbc_live_xxx` dans la documentation de l'API. Cet exemple est désormais en liste blanche. |
| Fichiers suivis (`git ls-files`) | Aucun `.env` réel. Seul `.env.example` est versionné, avec des valeurs vides. |
| Recherche ciblée | Rien trouvé pour : clés Stripe (`sk_`/`rk_`/`whsec_`), Supabase `service_role` (JWT), Gemini/Google (`AIza…`, `AQ.Ab…`), Anthropic (`sk-ant-`), Resend (`re_`), URL Postgres avec mot de passe (Neon), clés privées PEM. |
| Arbre de travail local | Seules alertes : `.env.local` (clés locales) et `.next/` (build). Les deux sont ignorés par Git et ne sont jamais poussés. |

**Conclusion :** aucun secret n'a été commité. Aucune révocation n'est nécessaire et l'historique n'a pas à être réécrit.

## Points d'attention

1. **Le dépôt GitHub est PUBLIC** (vérifié le 9 décembre 2026 avec `gh repo view`). La consigne demande un dépôt **privé**. À faire par le propriétaire : *Settings → General → Danger zone → Change visibility → Private*.
2. **Adresse des commits :** l'en-tête des commits contient un e-mail technique local (nom de machine). Ce n'est pas un secret. Pour l'éviter : `git config user.email "<id>+<login>@users.noreply.github.com"`.
3. **Clé Gemini :** elle a été transmise une fois dans la conversation avec l'agent, par capture d'écran. Elle ne figure ni dans Git ni dans les journaux : elle est seulement dans `.env.local`, qui n'est pas versionné. Par précaution, la régénérer dans Google AI Studio avant la mise en production officielle (procédure dans `SECURITY.md`).

## Protections mises en place

- **`.gitignore` strict :** `.env*` sauf `.env.example`, clés, certificats, `.vercel`, sauvegardes et exports.
- **Hook pre-commit** `scripts/git-hooks/pre-commit`, activé par `npm install` via `prepare` :
  - refuse les fichiers sensibles ;
  - lance gitleaks, ou `scripts/scan-secrets.mjs` si gitleaks est absent.
- **CI (GitHub Actions) :**
  - job `secrets` : gitleaks sur l'historique complet, bloquant ;
  - `npm audit` ;
  - `npm run scan:bundle` : vérifie que le build client ne contient aucun secret ni nom de variable serveur ;
  - `npm run test:security`.
- **CodeQL** (`.github/workflows/codeql.yml`) et **Dependabot** (`.github/dependabot.yml`).
- **GitHub Secret Scanning + Push Protection :** à activer par le propriétaire du dépôt (voir `SECURITY.md`).

## Relancer l'audit

```bash
brew install gitleaks         # ou binaire officiel
gitleaks git --redact -c .gitleaks.toml .
```
