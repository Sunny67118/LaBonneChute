import "server-only";
import { ANALYSIS_JSON_SCHEMA } from "./schema";
import { SYSTEM_PROMPT, userText } from "./prompt";
import { AiError, type ProviderCall, type ProviderInput } from "./types";

/**
 * Adaptateur Gemini (API REST generativelanguage v1beta, `generateContent`).
 * La clé part uniquement dans l'en-tête `x-goog-api-key` (jamais dans l'URL, donc jamais dans un journal d'accès).
 * Format vérifié par un appel réel (voir DECISIONS.md, chantier H).
 */
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

export const geminiConfigured = () => !!process.env.GEMINI_API_KEY;
export const geminiModel = () => process.env.GEMINI_MODEL || "gemini-3.5-flash";
const fallbackModel = () => process.env.GEMINI_FALLBACK_MODEL || "gemini-flash-latest";

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  modelVersion?: string;
  error?: { code?: number; status?: string; message?: string };
}

function classify(status: number, body: GeminiResponse | null): AiError {
  const s = body?.error?.status ?? "";
  const msg = body?.error?.message ?? "";
  if (status === 400 && /API key|API_KEY/i.test(msg)) return new AiError("invalid_key", false);
  if (status === 401 || status === 403) return new AiError("invalid_key", false);
  if (status === 429 || s === "RESOURCE_EXHAUSTED") return new AiError("quota", true);
  if (status === 404) return new AiError("model_not_found", false, true);
  if (status === 503 || status === 500 || status === 502 || status === 504) return new AiError("unavailable", true, true);
  return new AiError(`http_${status}`, false);
}

export async function callGemini(input: ProviderInput): Promise<ProviderCall> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new AiError("not_configured", false);
  const models = [...new Set([geminiModel(), fallbackModel()])];
  const body = (thinking: boolean) =>
    JSON.stringify({
      systemInstruction: { parts: [{ text: input.task?.system ?? SYSTEM_PROMPT }] },
      contents: [
        {
          role: "user",
          parts: [...input.images.map((img) => ({ inline_data: { mime_type: img.mediaType, data: img.base64 } })), { text: input.task?.text ?? userText(input.images.length, input.context) }],
        },
      ],
      generationConfig: {
        responseMimeType: "application/json",
        responseJsonSchema: input.task?.schema ?? ANALYSIS_JSON_SCHEMA,
        temperature: 0.2,
        maxOutputTokens: 4096,
        ...(thinking ? { thinkingConfig: { thinkingLevel: process.env.GEMINI_THINKING_LEVEL || "medium" } } : {}),
      },
    });

  let modelIdx = 0;
  let thinking = true;
  let attempt = 0;
  let lastError: AiError = new AiError("unavailable", true);
  while (attempt < 3) {
    const remaining = input.deadline - Date.now();
    if (remaining < 1500) throw new AiError("timeout", false);
    const model = models[modelIdx];
    let res: Response;
    try {
      res = await fetch(`${ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
        body: body(thinking),
        signal: AbortSignal.timeout(remaining),
        redirect: "error",
      });
    } catch (e) {
      if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) throw new AiError("timeout", false);
      lastError = new AiError("network", true);
      attempt++;
      await backoff(attempt, input.deadline);
      continue;
    }
    const json = (await res.json().catch(() => null)) as GeminiResponse | null;
    if (res.ok && json) {
      const cand = json.candidates?.[0];
      const text = (cand?.content?.parts ?? []).filter((p) => !p.thought && typeof p.text === "string").map((p) => p.text).join("");
      if (!text) throw new AiError(`empty_${(cand?.finishReason ?? "none").toLowerCase()}`, false);
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        throw new AiError("invalid_output", false);
      }
      const u = json.usageMetadata ?? {};
      return {
        raw,
        model: json.modelVersion ?? model,
        inputTokens: u.promptTokenCount ?? null,
        outputTokens: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) || null,
      };
    }
    // Certains modèles refusent le réglage de réflexion : on réessaie une fois sans.
    if (res.status === 400 && thinking && /thinking/i.test(json?.error?.message ?? "")) {
      thinking = false;
      continue;
    }
    lastError = classify(res.status, json);
    if (lastError.switchModel && modelIdx < models.length - 1) {
      modelIdx++;
      continue;
    }
    if (!lastError.retryable) throw lastError;
    attempt++;
    await backoff(attempt, input.deadline);
  }
  throw lastError;
}

async function backoff(attempt: number, deadline: number) {
  const wait = Math.min(800 * 2 ** (attempt - 1), Math.max(0, deadline - Date.now() - 2000));
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
}
