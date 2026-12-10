/**
 * npm run kb:build            → régénère knowledge/generated/*.md et src/server/agent/kb-data.generated.ts
 * npm run kb:build -- --check → échoue si la base générée est périmée (étape CI)
 *
 * Les articles « générés » viennent du CODE et des DONNÉES (aucune dérive possible) : routes et ancres déclarées,
 * définitions des champs de la fiche matière, droits par formule, API publique, glossaire.
 * Aucune valeur tarifaire n'y est écrite : les prix et taux restent des variables résolues par outil.
 */
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { AGENT_ROUTES, AGENT_ANCHORS } from "../src/lib/agent/routes";
import { parseArticle, chunkArticle, hardCodedValues, type KbArticle } from "../src/lib/agent/kb";
import { PLAN_FEATURE_LABELS, PLAN_LABELS, planFeatures } from "../src/lib/entitlements";
import { INITIAL_FIELD_DEFINITIONS } from "../src/server/specs-data";
import { openapiSpec } from "../src/lib/openapi";

const ROOT = process.cwd();
const KB = path.join(ROOT, "knowledge");
const GEN = path.join(KB, "generated");
const OUT = path.join(ROOT, "src/server/agent/kb-data.generated.ts");
const DATE = "généré";

const fm = (id: string, titre: string, pub: string, liens: string[]) =>
  `---\nid: ${id}\ntitre: ${titre}\npublic: ${pub}\nmise_a_jour: ${DATE}\nliens: [${liens.join(", ")}]\na_valider: false\n---\n\n# ${titre}\n`;

/** Glossaire : lu dans la migration qui l'insère (même source que la page /aide/glossaire). */
function glossaryFromMigration(): { term: string; definition: string }[] {
  const sql = readFileSync(path.join(ROOT, "supabase/migrations/0017_glossaire.sql"), "utf8");
  const out: { term: string; definition: string }[] = [];
  for (const m of sql.matchAll(/\('([^']+)',\s*'((?:[^']|'')+)',\s*'((?:[^']|'')+)'/g)) out.push({ term: m[2]!.replace(/''/g, "'"), definition: m[3]!.replace(/''/g, "'") });
  return out;
}

export function generatedArticles(): Record<string, string> {
  const files: Record<string, string> = {};

  // 1. Pages du site (routes déclarées) — public : pages publiques seulement ; connecté : pages de l'espace
  files["pages-publiques.md"] =
    fm("pages-publiques", "Pages publiques du site", "anonyme", ["/"]) +
    AGENT_ROUTES.filter((r) => r.audience === "public")
      .map((r) => `\n## ${r.label}\nPage « ${r.label} », adresse ${r.path}. Identifiant de route : ${r.id}.`)
      .join("\n") +
    "\n";
  files["pages-espace.md"] =
    fm("pages-espace", "Pages de l'espace connecté", "connecte", ["/app"]) +
    AGENT_ROUTES.filter((r) => r.audience === "user")
      .map((r) => `\n## ${r.label}\nPage « ${r.label} » de l'espace connecté, adresse ${r.path}.${r.anchors?.length ? ` Éléments repérables : ${r.anchors.map((a) => AGENT_ANCHORS[a] ?? a).join(", ")}.` : ""}`)
      .join("\n") +
    "\n";

  // 2. Droits par formule (sans aucun prix)
  files["formules-droits.md"] =
    fm("formules-droits", "Ce qu'inclut chaque formule", "anonyme", ["/tarifs"]) +
    (Object.keys(PLAN_LABELS) as (keyof typeof PLAN_LABELS)[])
      .map((p) => `\n## Formule ${PLAN_LABELS[p]}\nLa formule ${PLAN_LABELS[p]} inclut : ${planFeatures(p).filter((f) => f !== "zero_seller_commission").map((f) => PLAN_FEATURE_LABELS[f]).map((l) => (/^[A-Z][A-Z]/.test(l) ? l : l.charAt(0).toLowerCase() + l.slice(1))).join(" ; ")}. Commission vendeur : {{commission.${p}}}.`)
      .join("\n") +
    "\n";

  // 3. Champs de la fiche matière (définitions)
  const byFamily = new Map<string, typeof INITIAL_FIELD_DEFINITIONS>();
  for (const d of INITIAL_FIELD_DEFINITIONS) byFamily.set(d.family, [...(byFamily.get(d.family) ?? []), d]);
  const LEVEL = { required: "obligatoire", recommended: "recommandé", optional: "facultatif" } as const;
  files["fiche-matiere-champs.md"] =
    fm("fiche-matiere-champs", "Champs de la fiche matière", "anonyme", ["/app/vendre/declarer"]) +
    [...byFamily]
      .map(
        ([fam, defs]) =>
          `\n## Champs de la fiche ${fam === "commun" ? "(toutes matières)" : `famille ${fam.replace("_", " et ")}`}\n` +
          defs.map((d) => `- ${d.label_fr} (${LEVEL[d.level]}${d.unit ? `, en ${d.unit}` : ""})${d.help_fr ? ` : ${d.help_fr.replace(/\s+/g, " ")}` : ""}`).join("\n"),
      )
      .join("\n") +
    "\n";

  // 4. API publique (OpenAPI)
  const spec = openapiSpec("https://exemple.invalid", INITIAL_FIELD_DEFINITIONS) as { info?: { version?: string }; paths?: Record<string, Record<string, { summary?: string }>> };
  files["api-points.md"] =
    fm("api-points", "Points d'accès de l'API publique", "anonyme", ["/api/docs"]) +
    `\n## Points d'accès de l'API (version ${spec.info?.version ?? "?"})\nAPI réservée à la formule Connecté, authentifiée par clé.\n` +
    Object.entries(spec.paths ?? {})
      .flatMap(([p, ops]) => Object.entries(ops).map(([verb, op]) => `- ${verb.toUpperCase()} ${p}${op?.summary ? ` : ${op.summary}` : ""}`))
      .join("\n") +
    "\n";

  // 5. Glossaire
  files["glossaire-termes.md"] =
    fm("glossaire-termes", "Glossaire de l'approvisionnement", "anonyme", ["/aide/glossaire"]) + glossaryFromMigration().map((g) => `\n## ${g.term}\n${g.definition}`).join("\n") + "\n";

  return files;
}

export function loadArticles(genFiles: Record<string, string>): KbArticle[] {
  const manual = readdirSync(KB)
    .filter((f) => f.endsWith(".md"))
    .sort()
    .map((f) => parseArticle(readFileSync(path.join(KB, f), "utf8")));
  const gen = Object.keys(genFiles)
    .sort()
    .map((f) => parseArticle(genFiles[f]!, true));
  const all = [...manual, ...gen];
  const ids = new Set<string>();
  for (const a of all) {
    if (ids.has(a.id)) throw new Error(`Identifiant d'article en double : ${a.id}`);
    ids.add(a.id);
    const bad = hardCodedValues(a.body);
    if (bad.length) throw new Error(`Article ${a.id} : valeurs chiffrées en dur (${bad.join(", ")}) — utiliser une variable {{…}}`);
  }
  return all;
}

function renderData(articles: KbArticle[]): string {
  const chunks = articles.flatMap(chunkArticle);
  const prompt = readFileSync(path.join(ROOT, "agent/system-prompt.md"), "utf8").replace(/^<!--[\s\S]*?-->\s*/, "").trim();
  const promptVersion = createHash("sha256").update(prompt).digest("hex").slice(0, 12);
  return `// FICHIER GÉNÉRÉ par scripts/kb-build.ts (npm run kb:build) — NE PAS MODIFIER À LA MAIN.
import type { KbArticle, KbChunk } from "@/lib/agent/kb";

export const KB_ARTICLES: Omit<KbArticle, "body">[] = ${JSON.stringify(articles.map((a) => ({ ...a, body: undefined })), null, 1)};

/** Prompt système (agent/system-prompt.md) et son empreinte. */
export const SYSTEM_PROMPT = ${JSON.stringify(prompt)};
export const PROMPT_VERSION = ${JSON.stringify(promptVersion)};

export const KB_CHUNKS: KbChunk[] = ${JSON.stringify(chunks, null, 1)};
`;
}

if (process.argv[1] && /kb-build/.test(process.argv[1])) {
  const check = process.argv.includes("--check");
  const gen = generatedArticles();
  const articles = loadArticles(gen);
  const data = renderData(articles);
  const stale: string[] = [];
  for (const [f, content] of Object.entries(gen)) {
    const p = path.join(GEN, f);
    if (check) {
      if (!existsSync(p) || readFileSync(p, "utf8") !== content) stale.push(`knowledge/generated/${f}`);
    } else {
      mkdirSync(GEN, { recursive: true });
      writeFileSync(p, content);
    }
  }
  if (check) {
    if (!existsSync(OUT) || readFileSync(OUT, "utf8") !== data) stale.push(path.relative(ROOT, OUT));
    if (stale.length) {
      console.error(`Base de connaissances périmée : ${stale.join(", ")}. Lancez npm run kb:build.`);
      process.exit(1);
    }
    console.log(`Base de connaissances à jour (${articles.length} articles).`);
  } else {
    writeFileSync(OUT, data);
    console.log(`Base de connaissances : ${articles.length} articles, ${articles.flatMap(chunkArticle).length} passages.`);
  }
}
