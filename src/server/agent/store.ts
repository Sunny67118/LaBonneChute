import "server-only";
import { createHash } from "node:crypto";
import { getDb } from "../db";
import { audit } from "../notify";
import type { Card, PageContext } from "./types";

/**
 * Conversations (§ Q8, § Q10, § Q5.8) : seulement pour les utilisateurs connectés ; un utilisateur ne lit que
 * SES conversations (filtre user_id systématique). Rétention N jours (purge quotidienne), suppression à la demande.
 */
export interface ConvRow {
  id: string;
  title: string | null;
  updated_at: string;
  flagged: boolean;
  share_allowed: boolean;
}

export async function ensureConversation(userId: string, orgId: string | null, id: string | null, firstText: string, context: PageContext): Promise<string> {
  const db = await getDb();
  if (id) {
    const own = await db.one<{ id: string }>("select id from agent_conversations where id = $1 and user_id = $2", [id, userId]);
    if (own) return own.id;
  }
  const r = await db.one<{ id: string }>("insert into agent_conversations(user_id, organization_id, title, context) values ($1,$2,$3,$4) returning id", [
    userId,
    orgId,
    firstText.slice(0, 80),
    JSON.stringify(context),
  ]);
  return r!.id;
}

export async function history(userId: string, conversationId: string, max: number): Promise<{ role: "user" | "assistant"; text: string }[]> {
  const db = await getDb();
  const rows = await db.query<{ role: "user" | "assistant"; content: string }>(
    `select m.role, m.content from agent_messages m join agent_conversations c on c.id = m.conversation_id
     where c.id = $1 and c.user_id = $2 order by m.created_at desc limit $3`,
    [conversationId, userId, max],
  );
  return rows.reverse().map((r) => ({ role: r.role, text: r.content.slice(0, 1500) }));
}

export async function saveMessage(
  conversationId: string,
  m: { role: "user" | "assistant"; content: string; mode: "llm" | "faq" | "guard"; toolCalls?: string[]; cards?: Card[]; inTok?: number; outTok?: number; latency?: number; promptVersion?: string; model?: string | null },
): Promise<string> {
  const db = await getDb();
  // Les jetons d'action ne sont jamais stockés en clair dans l'historique
  const cards = (m.cards ?? []).map((c) => (c.type === "action" ? { ...c, token: "" } : c));
  const r = await db.one<{ id: string }>(
    `insert into agent_messages(conversation_id, role, content, tool_calls, cards, mode, input_tokens, output_tokens, latency_ms, prompt_version, model)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`,
    [conversationId, m.role, m.content, JSON.stringify((m.toolCalls ?? []).map((n) => ({ name: n }))), JSON.stringify(cards), m.mode, m.inTok ?? null, m.outTok ?? null, m.latency ?? null, m.promptVersion ?? null, m.model ?? null],
  );
  await db.query("update agent_conversations set updated_at = now() where id = $1", [conversationId]);
  return r!.id;
}

export async function listConversations(userId: string): Promise<ConvRow[]> {
  const db = await getDb();
  return db.query<ConvRow>("select id, title, updated_at, flagged, share_allowed from agent_conversations where user_id = $1 order by updated_at desc limit 50", [userId]);
}

export async function conversationMessages(userId: string, id: string) {
  const db = await getDb();
  const own = await db.one("select 1 from agent_conversations where id = $1 and user_id = $2", [id, userId]);
  if (!own) return null;
  return db.query<{ id: string; role: string; content: string; cards: Card[]; created_at: string }>("select id, role, content, cards, created_at from agent_messages where conversation_id = $1 order by created_at", [id]);
}

export async function deleteConversation(userId: string, id: string | "all"): Promise<number> {
  const db = await getDb();
  const rows =
    id === "all"
      ? await db.query<{ id: string }>("delete from agent_conversations where user_id = $1 returning id", [userId])
      : await db.query<{ id: string }>("delete from agent_conversations where id = $1 and user_id = $2 returning id", [id, userId]);
  if (rows.length) await audit("agent.conversations_deleted", { userId, details: { count: rows.length, all: id === "all" } });
  return rows.length;
}

export async function setSharing(userId: string, id: string, share: boolean) {
  const db = await getDb();
  await db.query("update agent_conversations set share_allowed = $3 where id = $1 and user_id = $2", [id, userId, share]);
}

export async function recordFeedback(userId: string | null, messageId: string, rating: 1 | -1, comment: string | null) {
  const db = await getDb();
  if (userId) {
    const own = await db.one<{ conversation_id: string }>(
      "select m.conversation_id from agent_messages m join agent_conversations c on c.id = m.conversation_id where m.id = $1 and c.user_id = $2 and m.role = 'assistant'",
      [messageId, userId],
    );
    if (!own) return false;
    await db.query("insert into agent_feedback(message_id, user_id, rating, comment) values ($1,$2,$3,$4) on conflict (message_id, user_id) do update set rating = excluded.rating, comment = excluded.comment", [messageId, userId, rating, comment]);
    // Pouce bas + commentaire = conversation « signalée » (consultable, anonymisée, par l'admin)
    if (rating === -1 && comment) await db.query("update agent_conversations set flagged = true where id = $1", [own.conversation_id]);
  }
  await db.query("insert into agent_events(kind, mode, user_id, anonymous, topic) values ('feedback', $1, $2, $3, null)", [rating === 1 ? "up" : "down", userId, !userId]);
  return true;
}

export const questionHash = (t: string) => createHash("sha256").update(t.trim().toLowerCase()).digest("hex").slice(0, 16);

/** Purge planifiée (cron quotidien) : conversations au-delà de la durée de rétention, actions et événements anciens. */
export async function purgeAgentData(retentionDays: number): Promise<{ conversations: number }> {
  const db = await getDb();
  const d = String(Math.max(1, Math.round(retentionDays)));
  const conv = await db.query<{ id: string }>("delete from agent_conversations where updated_at < now() - ($1 || ' days')::interval returning id", [d]);
  await db.query("delete from agent_actions where created_at < now() - ($1 || ' days')::interval", [d]);
  await db.query("delete from agent_events where created_at < now() - interval '400 days'");
  await db.query("update agent_events set question_excerpt = null where question_excerpt is not null and created_at < now() - ($1 || ' days')::interval", [d]);
  return { conversations: conv.length };
}
