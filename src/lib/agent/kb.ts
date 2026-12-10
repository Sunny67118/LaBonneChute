/**
 * Base de connaissances de Chuti (complément n° 5, § Q4) — fonctions pures, partagées par le script
 * `npm run kb:build`, le serveur et les tests.
 *
 * Un article = un fichier Markdown de /knowledge avec un en-tête YAML simple :
 *   id, titre, public (anonyme | connecte | connecte_plan | admin), mise_a_jour, liens, a_valider
 * Les valeurs dynamiques (prix, taux, seuils, statuts) ne sont JAMAIS écrites en dur : ce sont des variables
 * `{{tarif.volume.mensuel}}` remplacées au moment de la réponse par un outil qui lit la source de vérité.
 */
export type Audience = "anonyme" | "connecte" | "connecte_plan" | "admin";

export interface KbArticle {
  id: string;
  titre: string;
  public: Audience;
  mise_a_jour: string;
  liens: string[];
  a_valider: boolean;
  generated: boolean;
  body: string;
}

export interface KbChunk {
  id: string;
  article: string;
  titre: string;
  heading: string;
  text: string;
  audience: Audience;
  link: string | null;
  a_valider: boolean;
}

const AUDIENCES: Audience[] = ["anonyme", "connecte", "connecte_plan", "admin"];

export function parseArticle(src: string, generated = false): KbArticle {
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(src.replace(/\r\n/g, "\n"));
  if (!m) throw new Error("Article sans en-tête YAML");
  const meta: Record<string, string> = {};
  for (const line of m[1]!.split("\n")) {
    const kv = /^([a-z_]+):\s*(.*)$/.exec(line.trim());
    if (kv) meta[kv[1]!] = kv[2]!.trim();
  }
  for (const k of ["id", "titre", "public"]) if (!meta[k]) throw new Error(`Article : champ « ${k} » manquant`);
  if (!AUDIENCES.includes(meta.public as Audience)) throw new Error(`Article ${meta.id} : public inconnu « ${meta.public} »`);
  const liens = (meta.liens ?? "").replace(/^\[|\]$/g, "").split(",").map((s) => s.trim()).filter(Boolean);
  return {
    id: meta.id!,
    titre: meta.titre!,
    public: meta.public as Audience,
    mise_a_jour: meta.mise_a_jour ?? "",
    liens,
    a_valider: meta.a_valider === "true",
    generated,
    body: m[2]!.trim(),
  };
}

/** Découpe en passages cohérents : une section « ## » = un passage (titre de section inclus). */
export function chunkArticle(a: KbArticle): KbChunk[] {
  const out: KbChunk[] = [];
  const parts = a.body.split(/\n(?=## )/);
  let i = 0;
  for (const p of parts) {
    const lines = p.trim().split("\n");
    if (lines[0]?.startsWith("# ")) lines.shift();
    const heading = lines[0]?.startsWith("## ") ? lines.shift()!.slice(3).trim() : a.titre;
    const text = lines.join("\n").trim();
    if (!text) continue;
    out.push({ id: `${a.id}#${i++}`, article: a.id, titre: a.titre, heading, text, audience: a.public, link: a.liens[0] ?? null, a_valider: a.a_valider });
  }
  return out;
}

/** Audiences visibles pour un visiteur donné (filtre appliqué AVANT la recherche). */
export function audiencesFor(v: { loggedIn: boolean; canForecast: boolean; isAdmin: boolean }): Audience[] {
  const a: Audience[] = ["anonyme"];
  if (v.loggedIn) a.push("connecte");
  if (v.loggedIn && v.canForecast) a.push("connecte_plan");
  if (v.isAdmin) a.push("admin", "connecte", "connecte_plan");
  return [...new Set(a)];
}

export const VARIABLE_RE = /\{\{\s*([a-z0-9_.]+)\s*\}\}/g;

export function variablesOf(text: string): string[] {
  return [...new Set([...text.matchAll(VARIABLE_RE)].map((m) => m[1]!))];
}

/** Remplace les variables ; une variable inconnue devient « (valeur indisponible) », jamais une valeur inventée. */
export function fillVariables(text: string, values: Record<string, string>): string {
  return text.replace(VARIABLE_RE, (_, k: string) => values[k] ?? "(valeur indisponible)");
}

/** Valeurs chiffrées interdites dans les textes (montants, pourcentages) : elles doivent passer par une variable. */
export function hardCodedValues(text: string): string[] {
  const noVars = text.replace(VARIABLE_RE, "");
  return [...noVars.matchAll(/\d[\d\s.,]*\s?(?:€|%|euros?\b)/gi)].map((m) => m[0].trim());
}

// --- Recherche plein texte (repli sans vecteurs, et part « mots-clés » de l'index hybride) ---------------

const STOP = new Set(
  "le la les un une des de du d l et ou a à au aux en dans sur pour par avec sans ce cet cette ces mon ma mes ton ta tes son sa ses notre nos votre vos leur leurs je tu il elle on nous vous ils elles est sont être ai as avez ont que qui quoi quel quelle quels quelles comment combien pourquoi quand où ne pas plus y se s c qu n me m te t lui fait faire peut peux puis-je dois c'est est-ce".split(
    " ",
  ),
);

export const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’']/g, " ");

/** Racine grossière (pluriels, féminins, quelques suffixes verbaux). */
export const stemWord = (w: string) => w.replace(/(ements|ement|ations|ation|euses|euse|eurs|eur|ees|ee|es|s|x|er|ez|e)$/u, "") || w;

export function terms(s: string): string[] {
  return fold(s)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map(stemWord)
    .filter((w) => w.length > 1);
}

/** Score BM25 simplifié des passages pour une requête. */
export function keywordScores(query: string, chunks: Pick<KbChunk, "id" | "titre" | "heading" | "text">[]): Map<string, number> {
  const q = [...new Set(terms(query))];
  const docs = chunks.map((c) => ({ id: c.id, t: terms(`${c.titre} ${c.heading} ${c.heading} ${c.text}`) }));
  const N = docs.length || 1;
  const avg = docs.reduce((s, d) => s + d.t.length, 0) / N || 1;
  const df = new Map<string, number>();
  for (const d of docs) for (const w of new Set(d.t)) df.set(w, (df.get(w) ?? 0) + 1);
  const out = new Map<string, number>();
  for (const d of docs) {
    let s = 0;
    for (const w of q) {
      const tf = d.t.filter((x) => x === w).length;
      if (!tf) continue;
      const idf = Math.log(1 + (N - (df.get(w) ?? 0) + 0.5) / ((df.get(w) ?? 0) + 0.5));
      s += idf * ((tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * (d.t.length / avg))));
    }
    if (s > 0) out.set(d.id, s);
  }
  return out;
}
