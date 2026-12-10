import "server-only";
import { ANALYSIS_JSON_SCHEMA } from "./schema";
import { SYSTEM_PROMPT, userText } from "./prompt";
import { AiError, type ProviderCall, type ProviderInput } from "./types";

/** Adaptateur Claude (repli, utilisé seulement si ANTHROPIC_API_KEY est renseignée). */
export const claudeConfigured = () => !!process.env.ANTHROPIC_API_KEY;
export const claudeModel = () => process.env.ANTHROPIC_MODEL || "claude-opus-5-5";

/**
 * Le schéma partagé contient des bornes (minimum, maxItems…) utiles à Gemini ; on les retire pour Claude
 * (la validation Zod côté serveur les applique de toute façon) et on écrit les types nullables en anyOf.
 */
function forClaude(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(forClaude);
  if (!node || typeof node !== "object") return node;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node)) {
    if (["minimum", "maximum", "maxItems", "minItems"].includes(k)) continue;
    out[k] = forClaude(v);
  }
  if (Array.isArray(out.type)) {
    const types = out.type as string[];
    delete out.type;
    const rest = { ...out };
    return { anyOf: types.map((t) => ({ type: t })), ...(rest.description ? { description: rest.description } : {}) };
  }
  return out;
}

export async function callClaude(input: ProviderInput): Promise<ProviderCall> {
  if (!claudeConfigured()) throw new AiError("not_configured", false);
  const remaining = input.deadline - Date.now();
  if (remaining < 2000) throw new AiError("timeout", false);
  const model = claudeModel();
  const { default: Anthropic, APIError } = await import("@anthropic-ai/sdk");
  const client = new Anthropic({ timeout: remaining, maxRetries: 1 });
  try {
    const res = await client.messages.create({
      model,
      max_tokens: 16000,
      system: input.task?.system ?? SYSTEM_PROMPT,
      output_config: { format: { type: "json_schema", schema: forClaude(input.task?.schema ?? ANALYSIS_JSON_SCHEMA) as Record<string, unknown> }, effort: "medium" },
      messages: [
        {
          role: "user",
          content: [
            ...input.images.map((img) => ({ type: "image" as const, source: { type: "base64" as const, media_type: img.mediaType, data: img.base64 } })),
            { type: "text" as const, text: input.task?.text ?? userText(input.images.length, input.context) },
          ],
        },
      ],
    });
    if (res.stop_reason === "refusal" || res.stop_reason === "max_tokens") throw new AiError(`stop_${res.stop_reason}`, false);
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      throw new AiError("invalid_output", false);
    }
    return { raw, model, inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens };
  } catch (e) {
    if (e instanceof AiError) throw e;
    if (e instanceof APIError) {
      if (e.status === 401 || e.status === 403) throw new AiError("invalid_key", false);
      if (e.status === 429) throw new AiError("quota", false);
      throw new AiError(`http_${e.status ?? "x"}`, false);
    }
    if (e instanceof Error && /timeout|timed out|abort/i.test(e.message)) throw new AiError("timeout", false);
    throw new AiError("network", false);
  }
}
