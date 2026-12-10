import "server-only";
import { getDb } from "../db";
import { audit } from "../notify";
import { getEntitlements } from "../entitlements";
import { audiencesFor } from "@/lib/agent/kb";
import { maskSensitive } from "@/lib/agent/guard";
import { KB_ARTICLES } from "./kb-data.generated";
import { AGENT_ROUTES } from "@/lib/agent/routes";
import type { AgentCtx } from "./tools";

/** Statistiques de l'agent (§ Q9) — sur `agent_events`, qui ne contient aucun contenu de message. */
export async function agentStats(days = 30) {
  const db = await getDb();
  const d = String(days);
  const [sum, byDay, unanswered, topics, fb] = await Promise.all([
    db.one<{ msgs: number; answered: number; unanswered: number; errors: number; limits: number; faq: number; llm: number; guard: number; tin: string | null; tout: string | null; cost: string | null; avg_ms: number | null; actions: number; executed: number }>(
      `select count(*) filter (where kind in ('message','unanswered'))::int msgs,
              count(*) filter (where kind = 'message')::int answered,
              count(*) filter (where kind = 'unanswered')::int unanswered,
              count(*) filter (where kind = 'error')::int errors,
              count(*) filter (where kind = 'limit')::int limits,
              count(*) filter (where kind in ('message','unanswered') and mode = 'faq')::int faq,
              count(*) filter (where kind in ('message','unanswered') and mode = 'llm')::int llm,
              count(*) filter (where kind in ('message','unanswered') and mode = 'guard')::int guard,
              sum(input_tokens) tin, sum(output_tokens) tout, sum(cost_usd) cost,
              round(avg(latency_ms) filter (where kind in ('message','unanswered')))::int avg_ms,
              count(*) filter (where kind = 'action' and mode = 'proposed')::int actions,
              (select count(*)::int from agent_actions where status = 'executed' and created_at > now() - ($1 || ' days')::interval) executed
       from agent_events where created_at > now() - ($1 || ' days')::interval`,
      [d],
    ),
    db.query<{ d: string; n: number; conv: number }>(
      `select to_char(date_trunc('day', created_at), 'YYYY-MM-DD') d, count(*) filter (where kind in ('message','unanswered'))::int n,
              count(distinct coalesce(user_id::text, 'anon')) filter (where kind in ('message','unanswered'))::int conv
       from agent_events where created_at > now() - interval '14 days' group by 1 order by 1 desc`,
    ),
    db.query<{ question_hash: string; excerpt: string | null; n: number; last: string }>(
      `select question_hash, max(question_excerpt) excerpt, count(*)::int n, max(created_at)::text last from agent_events
       where kind = 'unanswered' and created_at > now() - ($1 || ' days')::interval group by question_hash order by n desc, last desc limit 20`,
      [d],
    ),
    db.query<{ topic: string; n: number }>(
      `select topic, count(*)::int n from agent_events where kind in ('message','unanswered') and topic is not null and created_at > now() - ($1 || ' days')::interval group by topic order by n desc limit 10`,
      [d],
    ),
    db.one<{ up: number; down: number }>(`select count(*) filter (where mode = 'up')::int up, count(*) filter (where mode = 'down')::int down from agent_events where kind = 'feedback' and created_at > now() - ($1 || ' days')::interval`, [d]),
  ]);
  return { sum, byDay, unanswered, topics, feedback: fb };
}

/** Conversations consultables par l'admin : UNIQUEMENT signalées ou partagées par l'utilisateur. */
export async function reviewableConversations() {
  const db = await getDb();
  return db.query<{ id: string; title: string | null; flagged: boolean; share_allowed: boolean; updated_at: string; n: number }>(
    `select c.id, c.title, c.flagged, c.share_allowed, c.updated_at, (select count(*)::int from agent_messages m where m.conversation_id = c.id) n
     from agent_conversations c where c.flagged or c.share_allowed order by c.updated_at desc limit 50`,
  );
}

/** Lecture admin d'une conversation : journalisée, contenu anonymisé (masquage + références et noms retirés). */
export async function adminReadConversation(adminId: string, id: string) {
  const db = await getDb();
  const c = await db.one<{ id: string; flagged: boolean; share_allowed: boolean; context: unknown }>("select id, flagged, share_allowed, context from agent_conversations where id = $1 and (flagged or share_allowed)", [id]);
  if (!c) return null;
  await audit("agent.admin_read_conversation", { userId: adminId, targetType: "agent_conversation", targetId: id, details: { flagged: c.flagged, shared: c.share_allowed } });
  const msgs = await db.query<{ role: string; content: string; mode: string; created_at: string; feedback: number | null; comment: string | null }>(
    `select m.role, m.content, m.mode, m.created_at, f.rating feedback, f.comment from agent_messages m left join agent_feedback f on f.message_id = m.id where m.conversation_id = $1 order by m.created_at`,
    [id],
  );
  const anon = (t: string) => maskSensitive(t).text.replace(/\bLOT-\d{4}-[A-Z0-9]{4,6}\b/g, "[lot]").replace(/\bTX-\d{4}-[A-Z0-9]{4,6}\b/g, "[transaction]");
  return { ...c, messages: msgs.map((m) => ({ ...m, content: anon(m.content), comment: m.comment ? anon(m.comment) : null })) };
}

/** Base de connaissances : articles, état « à valider », pages publiques sans article. */
export function kbOverview() {
  const covered = new Set(AGENT_ROUTES.filter((r) => r.article).map((r) => r.path));
  return {
    articles: KB_ARTICLES,
    toValidate: KB_ARTICLES.filter((a) => a.a_valider).length,
    pagesWithoutArticle: AGENT_ROUTES.filter((r) => r.audience !== "admin" && !covered.has(r.path)).map((r) => r.path),
  };
}

export type SimulatedProfile = "anonyme" | "vendeur_essentiel" | "acheteur" | "connecte";

/** Console de test : profil simulé (comptes de démonstration s'ils existent, sinon droits seuls). */
export async function simulatedCtx(profile: SimulatedProfile): Promise<AgentCtx> {
  const base: AgentCtx = { userId: null, orgId: null, orgCanSell: false, orgCanBuy: false, isAdmin: false, ent: null, audiences: ["anonyme"], demo: true, page: { path: "/" }, conversationId: null };
  if (profile === "anonyme") return base;
  const email = { vendeur_essentiel: "vendeur@demo", acheteur: "acheteur@demo", connecte: "connecte@demo" }[profile];
  const db = await getDb();
  const r = await db.one<{ user_id: string; org_id: string; can_sell: boolean; can_buy: boolean }>(
    "select u.id user_id, o.id org_id, o.can_sell, o.can_buy from users u join memberships m on m.user_id = u.id join organizations o on o.id = m.organization_id where u.email = $1 limit 1",
    [email],
  );
  if (!r) return { ...base, audiences: audiencesFor({ loggedIn: true, canForecast: profile === "connecte", isAdmin: false }) };
  const ent = await getEntitlements(r.org_id);
  return {
    ...base,
    userId: r.user_id,
    orgId: r.org_id,
    orgCanSell: r.can_sell,
    orgCanBuy: r.can_buy,
    ent,
    audiences: audiencesFor({ loggedIn: true, canForecast: ent.canForecast, isAdmin: false }),
    page: { path: profile === "acheteur" || profile === "connecte" ? "/app/acheter" : "/app/vendre", mode: profile === "acheteur" || profile === "connecte" ? "buy" : "sell" },
  };
}
