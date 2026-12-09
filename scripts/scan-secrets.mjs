#!/usr/bin/env node
/**
 * Détection de secrets sans dépendance.
 *   node scripts/scan-secrets.mjs --staged   → fichiers indexés (repli du hook pre-commit sans gitleaks)
 *   node scripts/scan-secrets.mjs --bundle   → build client (.next/static) : échoue si un secret
 *                                              ou le nom d'une variable serveur y apparaît.
 * N'affiche jamais la valeur trouvée, seulement le fichier et la règle.
 */
import { execSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

export const SECRET_PATTERNS = [
  ["stripe-secret", /\b(sk|rk)_(live|test)_[0-9A-Za-z]{16,}/],
  ["stripe-webhook", /\bwhsec_[0-9A-Za-z]{16,}/],
  ["anthropic", /\bsk-ant-[0-9A-Za-z_-]{20,}/],
  ["google-ai", /\b(AIza[0-9A-Za-z_-]{35}|AQ\.Ab[0-9A-Za-z_-]{30,})/],
  ["resend", /\bre_[0-9A-Za-z]{8,}_[0-9A-Za-z]{16,}/],
  ["jwt", /\beyJhbGciOi[0-9A-Za-z_-]{20,}\.[0-9A-Za-z_-]{20,}\./],
  ["postgres-url", /postgres(?:ql)?:\/\/[^:\s/'"]+:[^@\s'"]{8,}@/],
  ["private-key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["lbc-api-key", /\blbc_live_(?!xxx)[0-9A-Za-z_-]{20,}/],
];

/** Variables qui ne doivent exister que côté serveur. */
export const SERVER_ONLY_VARS = [
  "APP_SECRET",
  "DATABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "ANTHROPIC_API_KEY",
  "GEMINI_API_KEY",
  "RESEND_API_KEY",
  "CRON_SECRET",
];

function scanText(text) {
  const hits = [];
  for (const [id, re] of SECRET_PATTERNS) if (re.test(text)) hits.push(id);
  return hits;
}

function walk(dir, out = []) {
  for (const e of readdirSync(dir)) {
    const p = path.join(dir, e);
    const s = statSync(p);
    if (s.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

function main() {
  const mode = process.argv[2];
  const findings = [];
  if (mode === "--staged") {
    const files = execSync("git diff --cached --name-only --diff-filter=ACMR", { encoding: "utf8" }).split("\n").filter(Boolean);
    for (const f of files) {
      if (f.startsWith("node_modules/") || f === "package-lock.json" || !existsSync(f)) continue;
      const text = execSync(`git show :${JSON.stringify(f).slice(1, -1)}`, { encoding: "utf8", maxBuffer: 64 << 20 });
      for (const id of scanText(text)) findings.push(`${f} : ${id}`);
    }
  } else if (mode === "--bundle") {
    const dir = path.join(".next", "static");
    if (!existsSync(dir)) {
      console.error("Aucun build client (.next/static) : lancez `npm run build` d'abord.");
      process.exit(2);
    }
    // Valeurs réelles éventuellement présentes dans l'environnement du build.
    const values = SERVER_ONLY_VARS.map((k) => [k, process.env[k]]).filter(([, v]) => v && v.length >= 12);
    for (const f of walk(dir)) {
      if (!/\.(js|mjs|css|json|html|txt|map)$/.test(f)) continue;
      const text = readFileSync(f, "utf8");
      for (const id of scanText(text)) findings.push(`${f} : ${id}`);
      for (const name of SERVER_ONLY_VARS) if (text.includes(name)) findings.push(`${f} : nom de variable serveur ${name}`);
      for (const [name, v] of values) if (text.includes(v)) findings.push(`${f} : valeur de ${name}`);
    }
  } else {
    console.error("Usage : scan-secrets.mjs --staged | --bundle");
    process.exit(2);
  }
  if (findings.length) {
    console.error("Secrets potentiels détectés (valeurs masquées) :");
    for (const f of findings) console.error("  - " + f);
    process.exit(1);
  }
  console.log(mode === "--bundle" ? "Bundle client : aucun secret ni variable serveur." : "Aucun secret dans les fichiers indexés.");
}

main();
