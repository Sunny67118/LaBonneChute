import "server-only";
import { createHash } from "node:crypto";
import type { Queryable } from "../db";
import { fold, lotSearchText, queryTerms, stem, type SearchableLot } from "@/lib/search-lexicon";
import type { Embedder } from "./embedder";

/** Poids du score de mots-clés dans le score hybride (le cosinus e5 varie surtout entre 0,75 et 0,90). */
const KEYWORD_WEIGHT = 0.06;
/** Écart maximal au meilleur score hybride pour rester affiché. */
const WINDOW = 0.05;
/** Sans mot-clé commun suffisant, un lot n'est gardé que s'il est très proche du meilleur sur le sens. */
const CLOSE = 0.012;
/** Plancher absolu du cosinus quand aucun mot de la requête n'existe dans le catalogue. */
const MIN_COSINE = 0.835;

type IndexLot = SearchableLot & { id: string };

const hashOf = (model: string, text: string) => createHash("sha256").update(`${model}\n${text}`).digest("hex").slice(0, 32);

/** Calcule et enregistre les vecteurs manquants ou périmés ; renvoie tous les vecteurs des lots demandés. */
export async function ensureLotVectors(lots: IndexLot[], emb: Embedder, q: Queryable, max = 500): Promise<Map<string, Float32Array>> {
  const vectors = new Map<string, Float32Array>();
  if (lots.length === 0) return vectors;
  const texts = new Map(lots.map((l) => [l.id, lotSearchText(l)]));
  const stored = new Map(
    (await q.query<{ lot_id: string; hash: string; embedding: number[] }>("select lot_id, hash, embedding from lot_search_index where lot_id = any($1::uuid[])", [
      lots.map((l) => l.id),
    ])).map((r) => [r.lot_id, r]),
  );
  const todo: { id: string; text: string; hash: string }[] = [];
  for (const l of lots) {
    const text = texts.get(l.id)!;
    const h = hashOf(emb.model, text);
    const s = stored.get(l.id);
    if (s && s.hash === h && s.embedding?.length) vectors.set(l.id, Float32Array.from(s.embedding));
    else if (todo.length < max) todo.push({ id: l.id, text, hash: h });
  }
  if (todo.length) {
    const out = await emb.embed(todo.map((t) => t.text), "passage");
    const rows = todo.map((t, i) => ({ id: t.id, h: t.hash, e: Array.from(out[i]!, (x) => Math.round(x * 1e6) / 1e6) }));
    await q.query(
      `insert into lot_search_index(lot_id, hash, embedding, updated_at)
       select v.id, v.h, v.e, now() from jsonb_to_recordset($1::jsonb) as v(id uuid, h text, e real[])
       on conflict (lot_id) do update set hash = excluded.hash, embedding = excluded.embedding, updated_at = now()`,
      [JSON.stringify(rows)],
    );
    todo.forEach((t, i) => vectors.set(t.id, out[i]!));
  }
  return vectors;
}

const dot = (a: Float32Array, b: Float32Array) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
};

/**
 * Score de mots-clés pondéré par la rareté (IDF) : un terme présent dans peu de lots compte plus qu'un terme
 * présent partout. Comparaison des racines (pluriels, variantes). Les termes absents de tout le
 * catalogue sont ignorés (ils ne pénalisent personne).
 */
function keywordScores(query: string, docs: string[]): number[] {
  const terms = [...new Set(queryTerms(query).map(stem))];
  const sets = docs.map((d) => new Set(fold(d).split(" ").map(stem)));
  const n = docs.length;
  const weights = terms.map((t) => {
    const df = sets.filter((s) => s.has(t)).length;
    return df === 0 ? 0 : Math.log(1 + n / df);
  });
  const total = weights.reduce((a, b) => a + b, 0);
  if (total === 0) return docs.map(() => 0);
  return sets.map((s) => terms.reduce((acc, t, i) => acc + (s.has(t) ? weights[i]! : 0), 0) / total);
}

/**
 * Classe les lots par pertinence (cosinus du modèle + mots-clés pondérés sur le texte enrichi) et ne garde que
 * les résultats proches du meilleur : sur les mots-clés quand la requête en partage avec le catalogue, sinon sur le sens.
 */
export async function rankLots<T extends IndexLot>(lots: T[], query: string, emb: Embedder, q: Queryable, maxIndex = 500): Promise<(T & { relevance: number })[]> {
  if (lots.length === 0) return [];
  const [qv] = await emb.embed([query], "query");
  const vectors = await ensureLotVectors(lots, emb, q, maxIndex);
  const kws = keywordScores(query, lots.map((l) => lotSearchText(l)));
  const scored = lots
    .map((l, i) => {
      const v = vectors.get(l.id);
      const cos = v ? dot(qv!, v) : 0;
      return { l, cos, kw: kws[i]!, score: cos + KEYWORD_WEIGHT * kws[i]! };
    })
    .sort((a, b) => b.score - a.score);
  const best = scored[0]!;
  const bestKw = Math.max(...scored.map((s) => s.kw));
  const bestCos = Math.max(...scored.map((s) => s.cos));
  return scored
    .filter((s) =>
      bestKw > 0
        ? s.score >= best.score - WINDOW && (s.kw >= bestKw * 0.5 || s.cos >= bestCos - CLOSE)
        : s.cos >= Math.max(MIN_COSINE, bestCos - CLOSE),
    )
    .map((s) => ({ ...s.l, relevance: Math.round(s.score * 1000) / 1000 }));
}

/** Indexation de fond (cron) : vecteurs des lots publiés sans vecteur à jour. */
export async function indexPublishedLots(emb: Embedder, q: Queryable, max = 500) {
  const lots = await q.query<IndexLot>(
    "select id, title, material, form, grade, dimensions, packaging, description from lots where status = 'publie'",
  );
  const before = lots.length;
  await ensureLotVectors(lots, emb, q, max);
  return before;
}
