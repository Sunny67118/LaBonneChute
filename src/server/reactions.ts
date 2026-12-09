import "server-only";
import { getDb, type Queryable } from "./db";
import { UserError } from "@/lib/errors";
import { isAllowedReaction, type ReactionSummary } from "@/lib/reactions";

/** Le fil (lot, acheteur) auquel appartient le message, si l'organisation y participe. */
async function participantThread(messageId: string, orgId: string, q: Queryable) {
  if (!/^[0-9a-f-]{36}$/i.test(messageId)) return null;
  return q.one<{ lot_id: string; thread_buyer_org_id: string }>(
    `select m.lot_id, m.thread_buyer_org_id from messages m join lots l on l.id = m.lot_id
     where m.id = $1 and ($2::uuid = l.seller_org_id or $2::uuid = m.thread_buyer_org_id)`,
    [messageId, orgId],
  );
}

/** Ajoute ou retire la réaction de l'utilisateur (bascule). Refuse les non-participants et les valeurs hors liste. */
export async function toggleReaction(ctx: { userId: string; orgId: string }, messageId: string, emoji: unknown) {
  if (!isAllowedReaction(emoji)) throw new UserError("Réaction non autorisée.");
  const db = await getDb();
  const thread = await participantThread(messageId, ctx.orgId, db);
  if (!thread) throw new UserError("Message introuvable.");
  const removed = await db.query("delete from message_reactions where message_id = $1 and user_id = $2 and emoji = $3 returning 1", [messageId, ctx.userId, emoji]);
  if (removed.length === 0) {
    await db.query(
      "insert into message_reactions(message_id, user_id, organization_id, emoji) values ($1,$2,$3,$4) on conflict do nothing",
      [messageId, ctx.userId, ctx.orgId, emoji],
    );
  }
  return { added: removed.length === 0, thread };
}

/** Réactions d'un fil, regroupées par message puis par emoji. Vide si l'organisation ne participe pas au fil. */
export async function threadReactions(ctx: { userId: string; orgId: string }, lotId: string, buyerOrgId: string): Promise<Record<string, ReactionSummary[]>> {
  if (!/^[0-9a-f-]{36}$/i.test(lotId) || !/^[0-9a-f-]{36}$/i.test(buyerOrgId)) return {};
  const db = await getDb();
  const ok = await db.one("select 1 from lots where id = $1 and ($2::uuid = seller_org_id or $2::uuid = $3::uuid)", [lotId, ctx.orgId, buyerOrgId]);
  if (!ok) return {};
  const rows = await db.query<{ message_id: string; emoji: string; user_id: string; who: string }>(
    `select r.message_id, r.emoji, r.user_id, coalesce(nullif(u.full_name, ''), 'Utilisateur') || ' (' || o.name || ')' as who
     from message_reactions r join messages m on m.id = r.message_id
     join users u on u.id = r.user_id join organizations o on o.id = r.organization_id
     where m.lot_id = $1 and m.thread_buyer_org_id = $2 order by r.created_at`,
    [lotId, buyerOrgId],
  );
  const out: Record<string, ReactionSummary[]> = {};
  for (const r of rows) {
    const list = (out[r.message_id] ??= []);
    let s = list.find((x) => x.emoji === r.emoji);
    if (!s) list.push((s = { emoji: r.emoji, count: 0, mine: false, who: [] }));
    s.count++;
    s.who.push(r.user_id === ctx.userId ? "Vous" : r.who);
    if (r.user_id === ctx.userId) s.mine = true;
  }
  return out;
}
