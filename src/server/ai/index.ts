import "server-only";
import { createHash } from "node:crypto";
import { getDb } from "../db";
import { log } from "../log";
import { AnalysisSchema, manualPrediction, toPrediction, type Analysis, type Prediction } from "./schema";
import { PROMPT_VERSION } from "./prompt";
import { callGemini, geminiConfigured, geminiModel } from "./gemini";
import { callClaude, claudeConfigured, claudeModel } from "./claude";
import { AiError, type ProviderCall, type ProviderInput } from "./types";

export { toPrediction, manualPrediction, type Prediction, type Analysis };

/**
 * Point d'entrée unique de l'analyse photo : `analyzeLotPhotos(photos, context)`.
 * Ordre de repli : fournisseur choisi (AI_PROVIDER, Gemini par défaut) → autre fournisseur configuré → saisie manuelle.
 * L'application fonctionne sans aucune clé. Délai global ≈ 25 s. Cache par empreinte des photos.
 */

export type ProviderName = "gemini" | "claude";
export const TIMEOUT_MS = 25_000;
export const MAX_ANALYSIS_PHOTOS = 6;
export const UNAVAILABLE_MESSAGE = "L'analyse automatique est momentanément indisponible, vous pouvez compléter à la main.";

export interface AnalysisPhoto {
  /** SHA-256 de la variante 1600 px (déjà sans métadonnées). */
  hash: string;
  data: Buffer;
  mediaType?: "image/webp" | "image/jpeg" | "image/png";
}

export interface AnalysisResult {
  prediction: Prediction;
  analysis: Analysis | null;
  provider: ProviderName | "manuel";
  model: string | null;
  cached: boolean;
  /** Message affichable (jamais de détail technique ni de clé). */
  notice: string | null;
}

const PROVIDERS: Record<ProviderName, { configured: () => boolean; call: (i: ProviderInput) => Promise<ProviderCall>; model: () => string }> = {
  gemini: { configured: geminiConfigured, call: callGemini, model: geminiModel },
  claude: { configured: claudeConfigured, call: callClaude, model: claudeModel },
};

/** Fournisseurs à essayer, dans l'ordre. AI_PROVIDER=none → aucun (saisie manuelle). */
export function providerOrder(): ProviderName[] {
  const pref = (process.env.AI_PROVIDER || "gemini").toLowerCase();
  if (pref === "none") return [];
  const order: ProviderName[] = pref === "claude" ? ["claude", "gemini"] : ["gemini", "claude"];
  return order.filter((p) => PROVIDERS[p].configured());
}

export function aiStatus() {
  const order = providerOrder();
  return { setting: (process.env.AI_PROVIDER || "gemini").toLowerCase(), order, active: order[0] ?? null, model: order[0] ? PROVIDERS[order[0]].model() : null };
}

const num = (v: string | undefined, d: number) => (v != null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : d);
export const aiLimits = () => ({
  orgDay: num(process.env.AI_DAILY_LIMIT_PER_ORG, 60),
  orgMonth: num(process.env.AI_MONTHLY_LIMIT_PER_ORG, 600),
  globalDay: num(process.env.AI_DAILY_GLOBAL_LIMIT, 2000),
  globalMonth: num(process.env.AI_MONTHLY_GLOBAL_LIMIT, 20000),
});

/** Coût estimé en USD (tarif configurable, la facture Google fait foi). */
export function estimateCost(inputTokens: number | null, outputTokens: number | null) {
  const cin = num(process.env.AI_COST_INPUT_PER_MTOK, 0.3);
  const cout = num(process.env.AI_COST_OUTPUT_PER_MTOK, 2.5);
  return ((inputTokens ?? 0) * cin + (outputTokens ?? 0) * cout) / 1_000_000;
}

async function overLimit(orgId: string | null): Promise<boolean> {
  const l = aiLimits();
  const db = await getDb();
  const billable = "status in ('ok','error','timeout','quota','invalid_output','invalid_key') and not is_test";
  const g = await db.one<{ d: number; m: number }>(
    `select count(*) filter (where created_at > date_trunc('day', now()))::int as d, count(*)::int as m from ai_calls where ${billable} and created_at > date_trunc('month', now())`,
  );
  if ((l.globalDay > 0 && (g?.d ?? 0) >= l.globalDay) || (l.globalMonth > 0 && (g?.m ?? 0) >= l.globalMonth)) return true;
  if (!orgId) return false;
  const o = await db.one<{ d: number; m: number }>(
    `select count(*) filter (where created_at > date_trunc('day', now()))::int as d, count(*)::int as m from ai_calls where organization_id = $1 and ${billable} and created_at > date_trunc('month', now())`,
    [orgId],
  );
  return (l.orgDay > 0 && (o?.d ?? 0) >= l.orgDay) || (l.orgMonth > 0 && (o?.m ?? 0) >= l.orgMonth);
}

async function record(row: { orgId: string | null; userId: string | null; provider: string; model: string | null; status: string; latency?: number; photos: number; inTok?: number | null; outTok?: number | null; error?: string; test?: boolean }) {
  const cost = row.inTok != null || row.outTok != null ? estimateCost(row.inTok ?? null, row.outTok ?? null) : null;
  await (await getDb())
    .query(
      "insert into ai_calls(organization_id, user_id, provider, model, status, latency_ms, photos, input_tokens, output_tokens, cost_usd, error_code, is_test) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
      [row.orgId, row.userId, row.provider, row.model, row.status, row.latency ?? null, row.photos, row.inTok ?? null, row.outTok ?? null, cost, row.error ?? null, row.test ?? false],
    )
    .catch((e) => log.error("ai.record_failed", { error: String(e) }));
}

export function cacheKey(orgId: string | null, order: string[], photos: AnalysisPhoto[], context?: string) {
  return createHash("sha256")
    .update([PROMPT_VERSION, orgId ?? "-", order.join(">"), ...photos.map((p) => p.hash), (context ?? "").trim().toLowerCase()].join("|"))
    .digest("hex");
}

const statusOf = (code: string) =>
  code === "timeout" ? "timeout" : code === "quota" ? "quota" : code === "invalid_key" ? "invalid_key" : code === "invalid_output" || code.startsWith("empty_") || code.startsWith("stop_") ? "invalid_output" : "error";

export async function analyzeLotPhotos(
  photos: AnalysisPhoto[],
  context: string | undefined,
  opts: { orgId: string | null; userId: string | null; test?: boolean; useCache?: boolean } = { orgId: null, userId: null },
): Promise<AnalysisResult> {
  const selected = photos.slice(0, MAX_ANALYSIS_PHOTOS);
  const manual = (notice: string): AnalysisResult => ({ prediction: manualPrediction(notice), analysis: null, provider: "manuel", model: null, cached: false, notice });
  if (selected.length === 0) return manual("Ajoutez au moins une photo.");
  const order = providerOrder();
  if (order.length === 0) {
    await record({ orgId: opts.orgId, userId: opts.userId, provider: "manual", model: null, status: "disabled", photos: selected.length, test: opts.test });
    return manual("Analyse automatique non configurée : complétez les champs à la main.");
  }

  const key = cacheKey(opts.orgId, order, selected, context);
  const db = await getDb();
  if (opts.useCache !== false) {
    const hit = await db.one<{ result: Analysis; provider: ProviderName; model: string | null }>(
      "select result, provider, model from ai_analysis_cache where key = $1 and organization_id is not distinct from $2 and created_at > now() - interval '30 days'",
      [key, opts.orgId],
    );
    if (hit) {
      const analysis = AnalysisSchema.parse(hit.result);
      await record({ orgId: opts.orgId, userId: opts.userId, provider: hit.provider, model: hit.model, status: "cache", photos: selected.length, test: opts.test });
      return { prediction: toPrediction(analysis), analysis, provider: hit.provider, model: hit.model, cached: true, notice: null };
    }
  }
  if (!opts.test && (await overLimit(opts.orgId))) {
    await record({ orgId: opts.orgId, userId: opts.userId, provider: order[0], model: null, status: "limit", photos: selected.length });
    return manual("Limite d'analyses automatiques atteinte pour aujourd'hui : complétez les champs à la main.");
  }

  const input: ProviderInput = {
    images: selected.map((p) => ({ base64: p.data.toString("base64"), mediaType: p.mediaType ?? "image/webp" })),
    context,
    deadline: Date.now() + num(process.env.AI_TIMEOUT_MS, TIMEOUT_MS),
  };
  for (const name of order) {
    const started = Date.now();
    try {
      const call = await PROVIDERS[name].call(input);
      const parsed = AnalysisSchema.safeParse(call.raw);
      if (!parsed.success) {
        await record({ orgId: opts.orgId, userId: opts.userId, provider: name, model: call.model, status: "invalid_output", latency: Date.now() - started, photos: selected.length, inTok: call.inputTokens, outTok: call.outputTokens, error: "schema", test: opts.test });
        continue;
      }
      await record({ orgId: opts.orgId, userId: opts.userId, provider: name, model: call.model, status: "ok", latency: Date.now() - started, photos: selected.length, inTok: call.inputTokens, outTok: call.outputTokens, test: opts.test });
      await db
        .query("insert into ai_analysis_cache(key, organization_id, provider, model, result) values ($1,$2,$3,$4,$5) on conflict (key) do update set result = excluded.result, created_at = now()", [key, opts.orgId, name, call.model, JSON.stringify(parsed.data)])
        .catch(() => undefined);
      return { prediction: toPrediction(parsed.data), analysis: parsed.data, provider: name, model: call.model, cached: false, notice: null };
    } catch (e) {
      const code = e instanceof AiError ? e.code : "unexpected";
      if (!(e instanceof AiError)) log.error("ai.unexpected", { provider: name, error: e instanceof Error ? e.name : "unknown" });
      await record({ orgId: opts.orgId, userId: opts.userId, provider: name, model: PROVIDERS[name].model(), status: statusOf(code), latency: Date.now() - started, photos: selected.length, error: code, test: opts.test });
      if (code === "timeout") break; // délai global épuisé : on n'enchaîne pas sur un autre fournisseur
    }
  }
  return manual(UNAVAILABLE_MESSAGE);
}

/**
 * Exécute une autre tâche d'analyse d'image (même chaîne de fournisseurs, mêmes limites, même journal) :
 * renvoie la sortie brute du premier fournisseur qui répond, à valider par l'appelant. Jamais de repli inventé.
 */
export async function runVisionTask(
  images: { data: Buffer; mediaType: "image/webp" | "image/jpeg" | "image/png" }[],
  task: { system: string; schema: object; text: string },
  opts: { orgId: string | null; userId: string | null },
): Promise<{ raw: unknown; provider: ProviderName } | { raw: null; notice: string }> {
  const order = providerOrder();
  if (order.length === 0) return { raw: null, notice: "Lecture automatique non configurée : saisissez les valeurs à la main." };
  if (await overLimit(opts.orgId)) return { raw: null, notice: "Limite d'analyses automatiques atteinte pour aujourd'hui." };
  const input: ProviderInput = {
    images: images.map((i) => ({ base64: i.data.toString("base64"), mediaType: i.mediaType })),
    deadline: Date.now() + num(process.env.AI_TIMEOUT_MS, TIMEOUT_MS),
    task,
  };
  for (const name of order) {
    const started = Date.now();
    try {
      const call = await PROVIDERS[name].call(input);
      await record({ orgId: opts.orgId, userId: opts.userId, provider: name, model: call.model, status: "ok", latency: Date.now() - started, photos: images.length, inTok: call.inputTokens, outTok: call.outputTokens });
      return { raw: call.raw, provider: name };
    } catch (e) {
      const code = e instanceof AiError ? e.code : "unexpected";
      await record({ orgId: opts.orgId, userId: opts.userId, provider: name, model: PROVIDERS[name].model(), status: statusOf(code), latency: Date.now() - started, photos: images.length, error: code });
      if (code === "timeout") break;
    }
  }
  return { raw: null, notice: UNAVAILABLE_MESSAGE };
}
