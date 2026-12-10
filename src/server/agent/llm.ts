import "server-only";
import { agentEnv } from "./config";

/**
 * Fournisseurs de langage de Chuti (§ Q4.3) : Gemini par défaut, Claude en option, « none » = mode FAQ.
 * - Clés STRICTEMENT côté serveur (en-tête HTTP, jamais dans l'URL, jamais journalisées).
 * - Appel de fonctions (outils) + réponse en flux ; au plus MAX_ROUNDS tours d'outils.
 * - Toute erreur remonte en LlmError : le moteur bascule alors en mode FAQ (l'application ne casse jamais).
 */
export class LlmError extends Error {
  constructor(public code: "not_configured" | "timeout" | "quota" | "invalid_key" | "unavailable" | "bad_response" | "aborted") {
    super(code);
  }
}

export interface ToolDecl {
  name: string;
  description: string;
  parametersJsonSchema: Record<string, unknown>;
}

export interface LlmInput {
  system: string;
  history: { role: "user" | "assistant"; text: string }[];
  user: string;
  tools: ToolDecl[];
  runTool: (name: string, args: unknown) => Promise<unknown>;
  onText: (delta: string) => void;
  signal?: AbortSignal;
}

export interface LlmOutput {
  text: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  toolCalls: string[];
}

export const MAX_ROUNDS = 4;

export function llmConfigured(): boolean {
  const e = agentEnv();
  if (e.provider === "none") return false;
  if (e.provider === "claude") return !!process.env.ANTHROPIC_API_KEY;
  return !!process.env.GEMINI_API_KEY;
}

export function llmProvider(): { provider: "gemini" | "claude" | "none"; model: string | null; configured: boolean } {
  const e = agentEnv();
  const configured = llmConfigured();
  return { provider: e.provider, model: e.provider === "none" ? null : e.provider === "claude" ? e.claudeModel : e.model, configured };
}

export async function runLlm(input: LlmInput): Promise<LlmOutput> {
  if (!llmConfigured()) throw new LlmError("not_configured");
  return agentEnv().provider === "claude" ? runClaude(input) : runGemini(input);
}

// --- Gemini (API REST generativelanguage v1beta, streamGenerateContent + SSE) --------------------------------

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

interface GPart {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  functionCall?: { name: string; args?: unknown; id?: string };
  functionResponse?: { name: string; response: unknown; id?: string };
}

function classify(status: number): LlmError {
  if (status === 401 || status === 403 || status === 400) return new LlmError(status === 400 ? "bad_response" : "invalid_key");
  if (status === 429) return new LlmError("quota");
  return new LlmError("unavailable");
}

async function runGemini(input: LlmInput): Promise<LlmOutput> {
  const env = agentEnv();
  const key = process.env.GEMINI_API_KEY!;
  const deadline = Date.now() + env.timeoutMs;
  const contents: { role: "user" | "model"; parts: GPart[] }[] = [
    ...input.history.map((h) => ({ role: (h.role === "assistant" ? "model" : "user") as "user" | "model", parts: [{ text: h.text }] })),
    { role: "user", parts: [{ text: input.user }] },
  ];
  let text = "";
  let inTok = 0;
  let outTok = 0;
  const calls: string[] = [];
  let model = env.model;
  let triedFallback = false;

  for (let round = 0; round <= MAX_ROUNDS; round++) {
    const remaining = deadline - Date.now();
    if (remaining < 1000) throw new LlmError("timeout");
    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: input.system }] },
      contents,
      tools: round < MAX_ROUNDS && input.tools.length ? [{ functionDeclarations: input.tools }] : undefined,
      generationConfig: { temperature: 0.2, maxOutputTokens: env.maxOutputTokens, thinkingConfig: { thinkingLevel: process.env.AGENT_THINKING_LEVEL || "minimal" } },
    });
    let res: Response;
    try {
      res = await fetch(`${ENDPOINT}/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
        method: "POST",
        headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
        body,
        signal: input.signal ? AbortSignal.any([input.signal, AbortSignal.timeout(remaining)]) : AbortSignal.timeout(remaining),
        redirect: "error",
      });
    } catch (e) {
      if (input.signal?.aborted) throw new LlmError("aborted");
      throw new LlmError(e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError") ? "timeout" : "unavailable");
    }
    if (!res.ok || !res.body) {
      if ((res.status === 404 || res.status === 503) && !triedFallback && env.fallbackModel !== model) {
        triedFallback = true;
        model = env.fallbackModel;
        round--;
        continue;
      }
      throw classify(res.status);
    }
    const parts: GPart[] = [];
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read().catch(() => {
        throw new LlmError(input.signal?.aborted ? "aborted" : "unavailable");
      });
      if (done) break;
      buf += value;
      let idx: number;
      while ((idx = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (!line.startsWith("data:")) continue;
        let j: { candidates?: { content?: { parts?: GPart[] } }[]; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number }; modelVersion?: string };
        try {
          j = JSON.parse(line.slice(5));
        } catch {
          continue;
        }
        for (const p of j.candidates?.[0]?.content?.parts ?? []) {
          parts.push(p);
          if (p.text && !p.thought && !p.functionCall) {
            text += p.text;
            input.onText(p.text);
          }
        }
        if (j.usageMetadata) {
          inTok = Math.max(inTok, j.usageMetadata.promptTokenCount ?? 0);
          outTok = Math.max(outTok, (j.usageMetadata.candidatesTokenCount ?? 0) + (j.usageMetadata.thoughtsTokenCount ?? 0));
        }
        if (j.modelVersion) model = j.modelVersion;
      }
    }
    const fcs = parts.filter((p) => p.functionCall);
    if (!fcs.length) return { text, model, inputTokens: inTok, outputTokens: outTok, toolCalls: calls };
    // Le tour du modèle est renvoyé tel quel (signatures de réflexion comprises), puis les réponses des outils.
    contents.push({ role: "model", parts });
    const responses: GPart[] = [];
    for (const p of fcs) {
      const fc = p.functionCall!;
      calls.push(fc.name);
      const out = await input.runTool(fc.name, fc.args ?? {});
      responses.push({ functionResponse: { name: fc.name, response: { result: out }, ...(fc.id ? { id: fc.id } : {}) } });
    }
    contents.push({ role: "user", parts: responses });
  }
  return { text, model, inputTokens: inTok, outputTokens: outTok, toolCalls: calls };
}

// --- Claude (SDK officiel, en flux) ---------------------------------------------------------------------------

async function runClaude(input: LlmInput): Promise<LlmOutput> {
  const env = agentEnv();
  const { default: Anthropic, APIError } = await import("@anthropic-ai/sdk");
  const client = new Anthropic({ timeout: env.timeoutMs, maxRetries: 1 });
  type Msg = { role: "user" | "assistant"; content: unknown };
  const messages: Msg[] = [...input.history.map((h) => ({ role: h.role, content: h.text })), { role: "user", content: input.user }];
  const tools = input.tools.map((t) => ({ name: t.name, description: t.description, input_schema: { type: "object", ...t.parametersJsonSchema } }));
  let text = "";
  let inTok = 0;
  let outTok = 0;
  const calls: string[] = [];
  try {
    for (let round = 0; round <= MAX_ROUNDS; round++) {
      const stream = client.messages.stream(
        {
          model: env.claudeModel,
          max_tokens: env.maxOutputTokens * 2,
          system: input.system,
          messages: messages as never,
          ...(round < MAX_ROUNDS ? { tools: tools as never } : {}),
        },
        { signal: input.signal },
      );
      stream.on("text", (d: string) => {
        text += d;
        input.onText(d);
      });
      const msg = await stream.finalMessage();
      inTok += msg.usage.input_tokens;
      outTok += msg.usage.output_tokens;
      const uses = msg.content.filter((b) => b.type === "tool_use") as { type: "tool_use"; id: string; name: string; input: unknown }[];
      if (msg.stop_reason !== "tool_use" || !uses.length) return { text, model: msg.model, inputTokens: inTok, outputTokens: outTok, toolCalls: calls };
      messages.push({ role: "assistant", content: msg.content });
      const results = [];
      for (const u of uses) {
        calls.push(u.name);
        const out = await input.runTool(u.name, u.input);
        results.push({ type: "tool_result", tool_use_id: u.id, content: JSON.stringify(out) });
      }
      messages.push({ role: "user", content: results });
    }
  } catch (e) {
    if (input.signal?.aborted) throw new LlmError("aborted");
    if (e instanceof APIError) throw e.status === 429 ? new LlmError("quota") : e.status === 401 || e.status === 403 ? new LlmError("invalid_key") : new LlmError("unavailable");
    if (e instanceof LlmError) throw e;
    throw new LlmError("unavailable");
  }
  return { text, model: env.claudeModel, inputTokens: inTok, outputTokens: outTok, toolCalls: calls };
}
