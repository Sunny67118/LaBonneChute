import "server-only";
import { createHash } from "node:crypto";
import { getDb } from "../db";
import { log } from "../log";
import { embedderWithin } from "../search/embedder";
import { keywordScores, type Audience, type KbChunk } from "@/lib/agent/kb";
import { KB_CHUNKS } from "./kb-data.generated";

/**
 * Récupération (RAG) — § Q4.2.
 * - Filtre par audience AVANT la recherche : un visiteur anonyme ne « voit » jamais un passage réservé.
 * - Index hybride : mots-clés (BM25, en mémoire) + vecteurs (modèle e5 exécuté sur NOTRE serveur, aucune requête
 *   envoyée à un tiers ; vecteurs dans agent_kb_chunks, recalcul incrémental par empreinte).
 * - Seuil de pertinence : en dessous, « je ne sais pas » plutôt qu'une réponse inventée.
 */
export interface Hit extends KbChunk {
  score: number;
}

const hashChunk = (c: KbChunk, model: string) => createHash("sha256").update(`${model}\n${c.audience}\n${c.heading}\n${c.text}`).digest("hex").slice(0, 32);

const vectors = new Map<string, Float32Array>();
let indexedModel: string | null = null;
let syncing: Promise<{ total: number; embedded: number }> | null = null;
let lastSync = 0;

/** Synchronise la table agent_kb_chunks avec la base générée ; calcule les vecteurs manquants si le modèle est là. */
export function syncKbIndex(opts: { embed?: boolean; waitMs?: number } = {}): Promise<{ total: number; embedded: number }> {
  if (syncing) return syncing;
  syncing = (async () => {
    const db = await getDb();
    const emb = opts.embed === false ? null : await embedderWithin(opts.waitMs ?? 30_000);
    const model = emb?.model ?? null;
    const stored = new Map((await db.query<{ id: string; hash: string; embedding: number[] | null; model: string | null }>("select id, hash, embedding, model from agent_kb_chunks")).map((r) => [r.id, r]));
    const todo: KbChunk[] = [];
    for (const c of KB_CHUNKS) {
      const s = stored.get(c.id);
      const h = hashChunk(c, model ?? "-");
      if (s && s.hash === h && (!model || s.embedding?.length)) {
        if (s.embedding?.length) vectors.set(c.id, Float32Array.from(s.embedding));
      } else todo.push(c);
    }
    let embedded = 0;
    for (let i = 0; i < todo.length; i += 32) {
      const part = todo.slice(i, i + 32);
      const vecs = emb ? await emb.embed(part.map((c) => `${c.titre}. ${c.heading}. ${c.text}`), "passage").catch(() => null) : null;
      const rows = part.map((c, j) => ({ ...c, hash: hashChunk(c, vecs ? model! : "-"), model: vecs ? model : null, e: vecs ? Array.from(vecs[j]!, (x) => Math.round(x * 1e6) / 1e6) : null }));
      await db.query(
        `insert into agent_kb_chunks(id, article, titre, heading, text, audience, link, a_valider, hash, model, embedding, updated_at)
         select v.id, v.article, v.titre, v.heading, v.text, v.audience, v.link, v.a_valider, v.hash, v.model, v.e, now()
         from jsonb_to_recordset($1::jsonb) as v(id text, article text, titre text, heading text, text text, audience text, link text, a_valider boolean, hash text, model text, e real[])
         on conflict (id) do update set article = excluded.article, titre = excluded.titre, heading = excluded.heading, text = excluded.text, audience = excluded.audience,
           link = excluded.link, a_valider = excluded.a_valider, hash = excluded.hash, model = excluded.model, embedding = excluded.embedding, updated_at = now()`,
        [JSON.stringify(rows)],
      );
      if (vecs) {
        part.forEach((c, j) => vectors.set(c.id, vecs[j]!));
        embedded += part.length;
      }
    }
    // Passages supprimés de la base de connaissances
    await db.query("delete from agent_kb_chunks where not (id = any($1::text[]))", [KB_CHUNKS.map((c) => c.id)]);
    indexedModel = model;
    lastSync = Date.now();
    return { total: KB_CHUNKS.length, embedded };
  })().finally(() => {
    syncing = null;
  });
  return syncing;
}

const dot = (a: Float32Array, b: Float32Array) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
};

/** Pertinence minimale (mots-clés BM25) quand les vecteurs ne sont pas disponibles. */
const MIN_KEYWORD = 1.2;
/** Cosinus e5 minimal pour retenir un passage sans mot-clé commun. */
const MIN_COSINE = 0.83;

export async function searchKnowledge(query: string, audiences: Audience[], k = 4): Promise<Hit[]> {
  const pool = KB_CHUNKS.filter((c) => audiences.includes(c.audience));
  const kw = keywordScores(query, pool);
  const maxKw = Math.max(0, ...kw.values());
  let cos: Map<string, number> | null = null;
  if (vectors.size === 0 && !syncing && Date.now() - lastSync > 10 * 60_000) syncKbIndex().catch((e) => log.warn("agent.kb_sync_failed", { error: String(e?.message ?? e).slice(0, 120) }));
  if (vectors.size > 0) {
    const emb = await embedderWithin(1500);
    if (emb && emb.model === indexedModel) {
      const [qv] = await emb.embed([query], "query").catch(() => [undefined]);
      if (qv) cos = new Map(pool.filter((c) => vectors.has(c.id)).map((c) => [c.id, dot(qv, vectors.get(c.id)!)]));
    }
  }
  const scored: Hit[] = [];
  for (const c of pool) {
    const k1 = kw.get(c.id) ?? 0;
    const c1 = cos?.get(c.id) ?? 0;
    const relevant = k1 >= MIN_KEYWORD || c1 >= MIN_COSINE;
    if (!relevant) continue;
    // Score hybride : cosinus (0–1) + part mots-clés normalisée
    const score = (cos ? c1 : 0) + (maxKw > 0 ? (k1 / maxKw) * (cos ? 0.08 : 1) : 0);
    scored.push({ ...c, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, k);
}

/** Pour l'admin : état de l'index. */
export async function kbIndexStatus() {
  const db = await getDb();
  const r = await db.one<{ n: number; v: number; at: string | null }>("select count(*)::int n, count(embedding)::int v, max(updated_at)::text at from agent_kb_chunks");
  return { chunks: KB_CHUNKS.length, indexed: r?.n ?? 0, withVectors: r?.v ?? 0, updatedAt: r?.at ?? null, model: indexedModel };
}
