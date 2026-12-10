import "server-only";
import path from "node:path";
import { log } from "../log";

/**
 * Modèle d'embeddings Hugging Face exécuté SUR NOTRE SERVEUR (Transformers.js + ONNX Runtime) :
 * aucune requête de recherche n'est envoyée à un tiers. Hugging Face ne sert qu'à télécharger les poids du
 * modèle (une fois par instance, mis en cache disque).
 *
 * Par défaut : `Xenova/multilingual-e5-small` (licence MIT, 384 dimensions, version int8 ≈ 118 Mo).
 */
export interface Embedder {
  model: string;
  embed(texts: string[], kind: "query" | "passage"): Promise<Float32Array[]>;
}

type State = "idle" | "loading" | "ready" | "failed";
const g = globalThis as unknown as { __lbcEmbedder?: Promise<Embedder> | null; __lbcEmbedderState?: State; __lbcEmbedderTest?: Embedder | null };

export const semanticSearchEnabled = () => (process.env.SEMANTIC_SEARCH ?? "on").toLowerCase() !== "off";
export const searchModel = () => process.env.SEARCH_MODEL || "Xenova/multilingual-e5-small";
export const embedderState = (): State => (g.__lbcEmbedderTest ? "ready" : (g.__lbcEmbedderState ?? "idle"));

/** Tests : remplace le modèle par un embedder factice (null pour revenir au vrai). */
export function setEmbedderForTests(e: Embedder | null) {
  g.__lbcEmbedderTest = e;
}

async function load(): Promise<Embedder> {
  const model = searchModel();
  const started = Date.now();
  const { pipeline, env } = await import("@huggingface/transformers");
  env.cacheDir = process.env.MODELS_DIR || (process.env.VERCEL ? "/tmp/hf-models" : path.join(process.cwd(), ".data", "models"));
  env.allowLocalModels = false;
  const fe = await pipeline("feature-extraction", model, { dtype: "int8" });
  const prefix = /e5/i.test(model) ? { query: "query: ", passage: "passage: " } : { query: "", passage: "" };
  log.info("search.model_ready", { model, ms: Date.now() - started });
  return {
    model,
    async embed(texts, kind) {
      const out: Float32Array[] = [];
      for (let i = 0; i < texts.length; i += 32) {
        const chunk = texts.slice(i, i + 32);
        const t = await fe(chunk.map((x) => prefix[kind] + x), { pooling: "mean", normalize: true });
        const dim = t.dims.at(-1) as number;
        const data = t.data as Float32Array;
        for (let j = 0; j < chunk.length; j++) out.push(data.slice(j * dim, (j + 1) * dim));
      }
      return out;
    },
  };
}

/** Démarre le chargement si besoin (sans attendre). */
export function getEmbedder(): Promise<Embedder> {
  if (g.__lbcEmbedderTest) return Promise.resolve(g.__lbcEmbedderTest);
  if (!g.__lbcEmbedder) {
    g.__lbcEmbedderState = "loading";
    g.__lbcEmbedder = load().then(
      (e) => {
        g.__lbcEmbedderState = "ready";
        return e;
      },
      (err) => {
        g.__lbcEmbedderState = "failed";
        g.__lbcEmbedder = null; // nouvel essai au prochain appel
        log.warn("search.model_failed", { model: searchModel(), error: String(err?.message ?? err).slice(0, 200) });
        throw err;
      },
    );
    g.__lbcEmbedder.catch(() => undefined);
  }
  return g.__lbcEmbedder;
}

/** Le modèle s'il est prêt dans le délai donné, sinon null (le chargement continue en arrière-plan). */
export async function embedderWithin(ms: number): Promise<Embedder | null> {
  if (!semanticSearchEnabled()) return null;
  const p = getEmbedder().catch(() => null);
  if (embedderState() === "ready") return p;
  return Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);
}
