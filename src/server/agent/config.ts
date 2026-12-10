import "server-only";
import { getDb, type Queryable } from "../db";
import { PROMPT_VERSION, SYSTEM_PROMPT } from "./kb-data.generated";

/**
 * Configuration de Chuti.
 * - Secrets et choix techniques : variables d'environnement (serveur uniquement) — AGENT_PROVIDER, AGENT_MODEL,
 *   GEMINI_API_KEY, AGENT_DAILY_BUDGET, AGENT_RETENTION_DAYS, FEATURE_AGENT.
 * - Réglages non sensibles : table `agent_settings`, modifiables dans /admin/agent sans code.
 */
export { PROMPT_VERSION };

export type ContextKey = "public" | "sell" | "buy" | "forecast" | "forecast_locked" | "admin";

export const DEFAULT_AGENT_SETTINGS = {
  name: "Chuti",
  enabled: true,
  kill_switch: false,
  welcome: "Bonjour, je suis Chuti, l'assistant IA de La Bonne Chute. Posez-moi vos questions sur le site.",
  first_visit_bubble: "Une question ? Je suis là.",
  suggestions: {
    public: ["C'est quoi La Bonne Chute ?", "Combien ça coûte ?", "Comment ajouter mes chutes ?", "Le connecteur ERP, c'est quoi ?"],
    sell: ["Comment déclarer un lot ?", "Remettre en vente un ancien lot", "Quelle formule me convient ?"],
    buy: ["Trouver de la matière compatible", "Créer une alerte", "Comment payer en sécurité ?"],
    forecast: ["Pourquoi mon verdict est orange ?", "Que faire pour couvrir mon besoin ?"],
    forecast_locked: ["Qu'est-ce que je gagne avec Connecté ?"],
    admin: ["Comment fonctionne le radar ?", "Où modifier les tarifs ?"],
  } as Record<ContextKey, string[]>,
  user_daily_limit: 80,
  org_daily_limit: 300,
  anon_daily_limit: 30,
  burst_per_minute: 10,
  max_message_chars: 1200,
  max_history_messages: 10,
  proactive_tips: true,
  voice_input: false,
  photo_input: false,
  breaker_errors: 8,
};

export type AgentSettings = typeof DEFAULT_AGENT_SETTINGS & { retention_days: number };

const num = (v: string | undefined, d: number) => (v != null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : d);

export const agentEnv = () => ({
  provider: (process.env.AGENT_PROVIDER || "gemini").toLowerCase() as "gemini" | "claude" | "none",
  model: process.env.AGENT_MODEL || process.env.GEMINI_MODEL || "gemini-3.5-flash",
  fallbackModel: process.env.GEMINI_FALLBACK_MODEL || "gemini-flash-latest",
  claudeModel: process.env.ANTHROPIC_MODEL || "claude-opus-5-5",
  /** Budget quotidien global en USD (0 = illimité) */
  dailyBudgetUsd: num(process.env.AGENT_DAILY_BUDGET, 5),
  retentionDays: num(process.env.AGENT_RETENTION_DAYS, 90),
  featureOn: (process.env.FEATURE_AGENT ?? "on").toLowerCase() !== "off",
  timeoutMs: num(process.env.AGENT_TIMEOUT_MS, 25_000),
  maxOutputTokens: num(process.env.AGENT_MAX_OUTPUT_TOKENS, 700),
});

export async function getAgentSettings(q?: Queryable): Promise<AgentSettings> {
  const db = q ?? (await getDb());
  const rows = await db.query<{ key: string; value: unknown }>("select key, value from agent_settings");
  const out: Record<string, unknown> = { ...DEFAULT_AGENT_SETTINGS, retention_days: agentEnv().retentionDays };
  for (const r of rows) if (r.key in out) out[r.key] = r.value;
  return out as AgentSettings;
}

export async function setAgentSetting(key: keyof AgentSettings, value: unknown, userId: string | null) {
  const db = await getDb();
  await db.query(
    "insert into agent_settings(key, value, updated_by) values ($1, $2::jsonb, $3) on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()",
    [key, JSON.stringify(value), userId],
  );
}

/** Interrupteur général : FEATURE_AGENT=off (env) ou réglage admin `enabled=false`. */
export async function agentAvailable(q?: Queryable): Promise<{ enabled: boolean; killed: boolean; settings: AgentSettings }> {
  const settings = await getAgentSettings(q);
  return { enabled: agentEnv().featureOn && settings.enabled, killed: Boolean(settings.kill_switch), settings };
}

/** Prompt système versionné (agent/system-prompt.md), intégré au code par `npm run kb:build`. */
export const systemPrompt = () => SYSTEM_PROMPT;
