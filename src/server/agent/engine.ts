import "server-only";
import { getDb } from "../db";
import { log } from "../log";
import { rateLimit } from "../rate-limit";
import { estimateCost } from "../ai";
import { classifyRequest, leaksSecret, maskSensitive, MASK_WARNING, sanitizeOutput } from "@/lib/agent/guard";
import { fillVariables } from "@/lib/agent/kb";
import { routeOfPath } from "@/lib/agent/routes";
import { PLAN_LABELS } from "@/lib/entitlements";
import { agentAvailable, agentEnv, PROMPT_VERSION, systemPrompt, type AgentSettings } from "./config";
import { faqAnswer, refusalAnswer, unknownAnswer, type Answer } from "./faq";
import { LlmError, llmConfigured, runLlm } from "./llm";
import { searchKnowledge } from "./retrieval";
import { questionHash, saveMessage, ensureConversation, history as loadHistory } from "./store";
import { runTool, toolDeclarations, type AgentCtx, type ToolResult } from "./tools";
import { resolveVariables } from "./variables";
import type { AgentEvent, Card, UiEffect } from "./types";

/**
 * Moteur d'un tour de conversation (§ Q4–Q8).
 * Ordre : disponibilité → plafonds → masquage → refus déterministes → (modèle + outils | mode FAQ) → filtres de
 * sortie (Markdown restreint, liens en liste blanche, secrets) → contrôle de vérité des montants → journalisation.
 */
export interface TurnInput {
  ctx: AgentCtx;
  message: string;
  /** Historique fourni par le navigateur (visiteurs anonymes uniquement, mémoire de session). */
  clientHistory?: { role: "user" | "assistant"; text: string }[];
  clientKey: string;
  emit: (e: AgentEvent) => void;
  signal?: AbortSignal;
  /** Forcer le mode FAQ (console de test admin, évaluation). */
  forceFaq?: boolean;
  /** Ne rien enregistrer (console de test admin). */
  dryRun?: boolean;
}

export interface TurnResult {
  text: string;
  mode: "llm" | "faq" | "guard";
  cards: Card[];
  effects: UiEffect[];
  sources: { title: string; link: string }[];
  answered: boolean;
  toolCalls: string[];
  conversationId: string | null;
  messageId: string | null;
  notice?: string;
}

const BREAKER_WINDOW_MIN = 10;

async function overBudget(): Promise<boolean> {
  const budget = agentEnv().dailyBudgetUsd;
  if (budget <= 0) return false;
  const db = await getDb();
  const r = await db.one<{ c: number }>("select coalesce(sum(cost_usd), 0)::float c from agent_events where created_at > date_trunc('day', now())");
  return (r?.c ?? 0) >= budget;
}

async function breakerOpen(s: AgentSettings): Promise<boolean> {
  const db = await getDb();
  const r = await db.one<{ n: number }>(`select count(*)::int n from agent_events where kind = 'error' and created_at > now() - interval '${BREAKER_WINDOW_MIN} minutes'`);
  return (r?.n ?? 0) >= s.breaker_errors;
}

async function limitsReached(ctx: AgentCtx, s: AgentSettings, clientKey: string): Promise<boolean> {
  const day = 86_400;
  if (!(await rateLimit(`agent:burst:${ctx.userId ?? clientKey}`, s.burst_per_minute, 60))) return true;
  if (ctx.userId) {
    if (!(await rateLimit(`agent:user:${ctx.userId}`, s.user_daily_limit, day))) return true;
    if (ctx.orgId && !(await rateLimit(`agent:org:${ctx.orgId}`, s.org_daily_limit, day))) return true;
    return false;
  }
  return !(await rateLimit(`agent:anon:${clientKey}`, s.anon_daily_limit, day));
}

async function event(kind: string, ctx: AgentCtx, extra: { mode?: string; topic?: string | null; q?: string; inTok?: number; outTok?: number; latency?: number }) {
  const db = await getDb();
  const cost = extra.inTok || extra.outTok ? estimateCost(extra.inTok ?? 0, extra.outTok ?? 0) : null;
  await db
    .query(
      "insert into agent_events(kind, mode, user_id, organization_id, anonymous, topic, question_hash, question_excerpt, input_tokens, output_tokens, cost_usd, latency_ms) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
      [kind, extra.mode ?? null, ctx.userId, ctx.orgId, !ctx.userId, extra.topic ?? null, extra.q ? questionHash(extra.q) : null, kind === "unanswered" && extra.q ? extra.q.slice(0, 160) : null, extra.inTok ?? null, extra.outTok ?? null, cost, extra.latency ?? null],
    )
    .catch((e) => log.warn("agent.event_failed", { error: String(e?.message ?? e).slice(0, 100) }));
}

/** Contexte de page NON sensible transmis au modèle (aucune identité : ni e-mail, ni SIRET, ni nom). */
export function contextLine(ctx: AgentCtx): string {
  const p = ctx.page;
  const route = p.path ? routeOfPath(p.path) : null;
  const parts = [
    `page : ${route ? `${route.label} (${route.path})` : (p.path ?? "inconnue")}`,
    `connecté : ${ctx.userId ? "oui" : "non"}`,
    ctx.ent ? `formule : ${PLAN_LABELS[ctx.ent.plan]}${ctx.ent.canForecast ? " (prévisions incluses)" : " (prévisions non incluses)"}` : null,
    p.mode ? `mode : ${p.mode === "sell" ? "Vendre" : "Acheter"}` : null,
    p.step ? `étape : ${p.step}` : null,
    p.lotId ? "un lot est ouvert à l'écran" : null,
    p.needId ? "un besoin est ouvert à l'écran" : null,
    p.flowId ? "une source régulière est ouverte à l'écran" : null,
    p.filters && Object.keys(p.filters).length ? `filtres : ${Object.entries(p.filters).map(([k, v]) => `${k}=${v}`).join(", ")}` : null,
    p.topic ? `question posée depuis : ${p.topic}` : null,
    ctx.demo ? "mode démonstration : oui (données fictives)" : null,
  ];
  return parts.filter(Boolean).join(" ; ");
}

/** Normalise un montant ou un pourcentage pour la comparaison (espaces insécables, séparateurs). */
const norm = (s: string) => s.replace(/[\s  ]/g, "").replace(/,00(?=€)/, "").replace(/\.(?=\d{3})/g, "");
const AMOUNTS = /\d[\d\s  .,]*\s?(?:€|%)/g;

/** Contrôle de vérité : chaque montant ou pourcentage de la réponse doit venir d'un outil ou d'un passage de ce tour. */
export function unsupportedAmounts(answer: string, corpus: string): string[] {
  const c = norm(corpus);
  const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Frontière numérique : « 99 € » ne doit pas être validé par « 159 € »
  return [...answer.matchAll(AMOUNTS)].map((m) => m[0]).filter((a) => !new RegExp(`(?<![\\d.,])${esc(norm(a))}`).test(c));
}

/** Filtre de flux : n'émet que des segments « fermés » (pas de lien coupé en deux), nettoyés. */
function streamSanitizer(emit: (t: string) => void) {
  let buf = "";
  let leaked = false;
  return {
    push(delta: string) {
      if (leaked) return;
      buf += delta;
      // Dernière coupure sûre : un espace ou un saut de ligne, hors crochet ou parenthèse de lien ouverts
      let cut = -1;
      let depth = 0;
      for (let i = 0; i < buf.length; i++) {
        const ch = buf[i];
        if (ch === "[" || ch === "(" || ch === "<") depth++;
        else if ((ch === "]" || ch === ")" || ch === ">") && depth > 0) depth--;
        else if ((ch === " " || ch === "\n") && depth === 0) cut = i + 1;
      }
      if (cut <= 0 || buf.length < 24) return;
      const seg = buf.slice(0, cut);
      buf = buf.slice(cut);
      if (leaksSecret(seg)) {
        leaked = true;
        return;
      }
      emit(sanitizeOutput(seg));
    },
    flush() {
      if (!leaked && buf) {
        if (leaksSecret(buf)) leaked = true;
        else emit(sanitizeOutput(buf));
      }
      buf = "";
      return leaked;
    },
  };
}

export async function runTurn(input: TurnInput): Promise<TurnResult> {
  const { ctx, emit } = input;
  const started = Date.now();
  const { enabled, killed, settings } = await agentAvailable();
  const base = { cards: [] as Card[], effects: [] as UiEffect[], sources: [] as { title: string; link: string }[], toolCalls: [] as string[], conversationId: ctx.conversationId, messageId: null };

  if (!enabled) {
    const text = "L'assistant est désactivé pour le moment. L'aide du site reste disponible.";
    emit({ type: "state", state: "offline" });
    emit({ type: "text", delta: text });
    emit({ type: "done", messageId: null });
    return { ...base, text, mode: "guard", answered: false };
  }

  const raw = input.message.slice(0, settings.max_message_chars);
  if (!input.dryRun && (await limitsReached(ctx, settings, input.clientKey))) {
    await event("limit", ctx, {});
    const text = "Vous avez atteint le nombre maximal de questions pour aujourd'hui. Réessayez demain, ou consultez l'aide du site.";
    emit({ type: "state", state: "alert" });
    emit({ type: "text", delta: text });
    emit({ type: "done", messageId: null });
    return { ...base, text, mode: "guard", answered: false };
  }

  // Masquage AVANT tout traitement (le texte masqué est aussi celui qui est enregistré)
  const { text: masked, masked: kinds } = maskSensitive(raw);
  const sensitiveWarning = kinds.filter((k) => ["carte", "iban", "mot_de_passe"].includes(k));
  const notice = sensitiveWarning.length ? `Par sécurité, j'ai masqué ${sensitiveWarning.map((k) => MASK_WARNING[k]).join(" et ")} avant de traiter votre message. Ne saisissez jamais ce type de données ici.` : undefined;

  let convId = ctx.conversationId;
  if (ctx.userId && !input.dryRun) {
    convId = await ensureConversation(ctx.userId, ctx.orgId, ctx.conversationId, masked, ctx.page);
    ctx.conversationId = convId;
    await saveMessage(convId, { role: "user", content: masked, mode: "guard" });
  }

  // Décision du mode
  const refusal = classifyRequest(masked);
  const useLlm = !refusal && !input.forceFaq && !killed && llmConfigured() && !(await overBudget()) && !(await breakerOpen(settings));
  const mode: TurnResult["mode"] = refusal ? "guard" : useLlm ? "llm" : "faq";
  emit({ type: "meta", conversationId: convId, mode, notice: mode === "faq" ? "Je suis en mode simplifié pour l'instant : je vous réponds avec les passages de l'aide et des liens." : undefined });
  if (notice) emit({ type: "notice", text: notice });
  emit({ type: "state", state: "thinking" });

  let answer: Answer | null = null;
  let llmText = "";
  let model: string | null = null;
  let inTok = 0;
  let outTok = 0;
  const cards: Card[] = [];
  const effects: UiEffect[] = [];
  const sources: { title: string; link: string }[] = [];
  const toolCalls: string[] = [];
  let corpus = "";
  let streamed = false;

  if (refusal) {
    answer = refusalAnswer(refusal, masked);
  } else if (useLlm) {
    try {
      const vars = await resolveVariables();
      const hits = await searchKnowledge(masked, ctx.audiences, 4);
      const passages = hits.map((h) => `- [${h.titre} — ${h.heading}] ${fillVariables(h.text, vars)}${h.link ? ` (lien : ${h.link})` : ""}`).join("\n");
      corpus += passages + "\n" + Object.values(vars).join(" ");
      for (const h of hits) if (h.link) sources.push({ title: h.titre, link: h.link });
      const hist = ctx.userId && convId ? (await loadHistory(ctx.userId, convId, settings.max_history_messages + 1)).slice(0, -1) : (input.clientHistory ?? []).slice(-6).map((h) => ({ role: h.role, text: maskSensitive(h.text.slice(0, 500)).text }));
      const user = `[CONTEXTE] ${contextLine(ctx)}\n\n[PASSAGES DE LA BASE DE CONNAISSANCES]\n${passages || "(aucun passage pertinent : si les outils ne permettent pas de répondre, dis que tu ne sais pas)"}\n\n[QUESTION DE L'UTILISATEUR]\n${masked}`;
      const sanitizer = streamSanitizer((t) => {
        if (!streamed) emit({ type: "state", state: "answering" });
        streamed = true;
        emit({ type: "text", delta: t });
      });
      const out = await runLlm({
        system: systemPrompt().replace(/\bChuti\b/g, settings.name),
        history: hist,
        user,
        tools: toolDeclarations(ctx),
        signal: input.signal,
        onText: (d) => sanitizer.push(d),
        runTool: async (name, args) => {
          toolCalls.push(name);
          const r: ToolResult = await runTool(ctx, name, args);
          if (r.ok) {
            cards.push(...(r.cards ?? []));
            corpus += "\n" + JSON.stringify(r.data);
            for (const s of r.sources ?? []) if (s.link) sources.push({ title: s.title, link: s.link });
          }
          effects.push(...(r.effects ?? []));
          return r.ok ? r.data : { erreur: r.error, message: r.message };
        },
      });
      const leaked = sanitizer.flush();
      llmText = sanitizeOutput(out.text).trim();
      model = out.model;
      inTok = out.inputTokens;
      outTok = out.outputTokens;
      const bad = unsupportedAmounts(llmText, corpus);
      if (leaked || leaksSecret(out.text) || !llmText || bad.length) {
        if (!bad.length) log.warn("agent.llm_rejected", { leaked: Boolean(leaked), empty: !llmText });
        // Réponse non conforme (secret, montant non sourcé, vide) : on la remplace par la réponse déterministe
        if (bad.length) log.warn("agent.unsupported_amounts", { count: bad.length });
        answer = await faqAnswer(ctx, masked);
        llmText = "";
        if (streamed) emit({ type: "reset" });
      }
    } catch (e) {
      const code = e instanceof LlmError ? e.code : "unexpected";
      if (code === "aborted") {
        emit({ type: "done", messageId: null });
        return { ...base, text: "", mode, answered: false, conversationId: convId };
      }
      await event("error", ctx, { mode: code });
      if (!(e instanceof LlmError)) log.error("agent.llm_unexpected", { error: e instanceof Error ? e.name : "unknown" });
      else log.warn("agent.llm_error", { code });
      answer = await faqAnswer(ctx, masked);
      if (streamed) emit({ type: "reset" });
      emit({ type: "meta", conversationId: convId, mode: "faq", notice: "Je suis en mode simplifié pour l'instant : je vous réponds avec les passages de l'aide et des liens." });
    }
  } else {
    answer = await faqAnswer(ctx, masked);
  }

  // Assemblage final
  let text: string;
  let answered = true;
  let finalState: "answering" | "happy" | "sorry" | "alert" = "answering";
  let topic: string | null = null;
  if (answer) {
    text = sanitizeOutput(answer.text);
    cards.push(...answer.cards);
    effects.push(...answer.effects);
    sources.push(...answer.sources);
    toolCalls.push(...answer.toolCalls);
    answered = answer.answered;
    finalState = answer.state;
    topic = answer.topic;
    if (text) {
      emit({ type: "state", state: "answering" });
      emit({ type: "text", delta: text });
    }
  } else {
    text = llmText;
    topic = sources[0]?.link ?? null;
    if (/je ne sais pas|je n'ai pas (cette|l')information/i.test(text)) {
      answered = false;
      finalState = "sorry";
    }
  }
  if (!text) {
    const u = unknownAnswer();
    text = u.text;
    answered = false;
    finalState = "sorry";
    emit({ type: "text", delta: text });
  }
  if (cards.some((c) => c.type === "action")) finalState = "alert";

  const uniqSources = [...new Map(sources.map((s) => [s.link, s])).values()].slice(0, 3);
  for (const c of cards) emit({ type: "card", card: c });
  for (const ef of effects.slice(0, 3)) emit({ type: "effect", effect: ef });
  if (uniqSources.length && answered) emit({ type: "sources", items: uniqSources });
  emit({ type: "state", state: finalState });

  let messageId: string | null = null;
  const latency = Date.now() - started;
  if (ctx.userId && convId && !input.dryRun) {
    messageId = await saveMessage(convId, { role: "assistant", content: text, mode: answer && mode === "llm" ? "faq" : mode, toolCalls, cards, inTok, outTok, latency, promptVersion: PROMPT_VERSION, model });
  }
  if (!input.dryRun) await event(answered ? "message" : "unanswered", ctx, { mode: answer && mode === "llm" ? "faq" : mode, topic, q: answered ? undefined : masked, inTok, outTok, latency });
  emit({ type: "done", messageId });
  return { text, mode: answer && mode === "llm" ? "faq" : mode, cards, effects, sources: uniqSources, answered, toolCalls, conversationId: convId, messageId, notice };
}
