"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/server/auth";
import { audit } from "@/server/notify";
import { rateLimit } from "@/server/rate-limit";
import { runAction, str, toMessage, withOk } from "@/server/action-utils";
import { setAgentSetting, type ContextKey } from "@/server/agent/config";
import { syncKbIndex } from "@/server/agent/retrieval";
import { runTurn } from "@/server/agent/engine";
import { simulatedCtx, type SimulatedProfile } from "@/server/agent/admin";

const lines = (s: string, max: number) =>
  s
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, max)
    .map((l) => l.slice(0, 120));

const SettingsSchema = z.object({
  name: z.string().trim().min(2).max(30),
  welcome: z.string().trim().min(5).max(300),
  first_visit_bubble: z.string().trim().min(2).max(80),
  user_daily_limit: z.coerce.number().int().min(1).max(10_000),
  org_daily_limit: z.coerce.number().int().min(1).max(100_000),
  anon_daily_limit: z.coerce.number().int().min(0).max(10_000),
  burst_per_minute: z.coerce.number().int().min(1).max(600),
  max_message_chars: z.coerce.number().int().min(100).max(4000),
  max_history_messages: z.coerce.number().int().min(0).max(40),
  retention_days: z.coerce.number().int().min(1).max(730),
  breaker_errors: z.coerce.number().int().min(1).max(1000),
});

/** Réglages non sensibles de l'agent (aucune clé : celles-ci restent dans les variables d'environnement). */
export async function saveAgentSettings(fd: FormData) {
  await runAction("/admin/agent", async () => {
    const ctx = await requireAdmin();
    const s = SettingsSchema.parse(Object.fromEntries(fd));
    for (const [k, v] of Object.entries(s)) await setAgentSetting(k as never, v, ctx.user.id);
    const suggestions: Record<string, string[]> = {};
    for (const k of ["public", "sell", "buy", "forecast", "forecast_locked", "admin"] as ContextKey[]) suggestions[k] = lines(str(fd, `sugg_${k}`), 6);
    await setAgentSetting("suggestions", suggestions, ctx.user.id);
    for (const k of ["proactive_tips", "voice_input", "photo_input"] as const) await setAgentSetting(k, fd.get(k) === "on", ctx.user.id);
    await audit("agent.settings_updated", { userId: ctx.user.id });
    revalidatePath("/admin/agent");
    return withOk("/admin/agent", "Réglages enregistrés.");
  });
}

export async function toggleAgent(fd: FormData) {
  await runAction("/admin/agent", async () => {
    const ctx = await requireAdmin();
    const which = str(fd, "which") === "kill_switch" ? "kill_switch" : "enabled";
    const value = str(fd, "value") === "true";
    await setAgentSetting(which, value, ctx.user.id);
    await audit(`agent.${which}`, { userId: ctx.user.id, details: { value } });
    revalidatePath("/admin/agent");
    return withOk("/admin/agent", which === "kill_switch" ? (value ? "Coupe-circuit activé : mode simplifié forcé." : "Coupe-circuit levé.") : value ? "Assistant activé." : "Assistant désactivé.");
  });
}

export async function rebuildKbIndex() {
  await runAction("/admin/agent", async () => {
    const ctx = await requireAdmin();
    const r = await syncKbIndex({ waitMs: 60_000 });
    await audit("agent.kb_rebuilt", { userId: ctx.user.id, details: r });
    revalidatePath("/admin/agent");
    return withOk("/admin/agent", `Index reconstruit : ${r.total} passages, ${r.embedded} vecteur(s) recalculé(s).`);
  });
}

export interface ConsoleState {
  ok: boolean;
  text?: string;
  mode?: string;
  tools?: string[];
  cards?: string;
  message?: string;
}

/** Console de test : question posée avec un profil simulé (rien n'est enregistré, plafonds non décomptés). */
export async function agentConsole(_prev: ConsoleState, fd: FormData): Promise<ConsoleState> {
  const admin = await requireAdmin();
  if (!(await rateLimit(`agent-console:${admin.user.id}`, 40, 3600))) return { ok: false, message: "Trop de tests cette heure-ci." };
  const q = str(fd, "question").slice(0, 1000);
  if (q.length < 2) return { ok: false, message: "Saisissez une question." };
  const profile = (["anonyme", "vendeur_essentiel", "acheteur", "connecte"].includes(str(fd, "profile")) ? str(fd, "profile") : "anonyme") as SimulatedProfile;
  try {
    const ctx = await simulatedCtx(profile);
    const r = await runTurn({ ctx, message: q, clientKey: `console:${admin.user.id}`, emit: () => undefined, dryRun: true, forceFaq: fd.get("faq") === "on" });
    return { ok: true, text: r.text, mode: r.mode, tools: r.toolCalls, cards: r.cards.length ? JSON.stringify(r.cards.map((c) => (c.type === "action" ? { ...c, token: "…" } : c)), null, 2) : undefined };
  } catch (e) {
    return { ok: false, message: toMessage(e) };
  }
}
