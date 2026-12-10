import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { getDb } from "../db";
import { randomToken, sha256 } from "../crypto";
import { audit, sendEmail, emailLayout } from "../notify";
import { createLot } from "../lots";
import { duplicateLot } from "../republish";
import { saveNeed, NeedSchema } from "../supply";
import { setFollow } from "../flows";
import { getEntitlements } from "../entitlements";
import { log } from "../log";
import type { AgentCtx, ToolResult } from "./tools";

/**
 * Mécanique de confirmation (§ Q7.2) :
 * 1. un outil propose_* enregistre une « action proposée » (type, paramètres validés, résumé, jeton à usage
 *    unique de courte durée lié à l'utilisateur, à l'organisation et à l'empreinte des paramètres) ;
 * 2. le panneau affiche une carte avec les valeurs exactes ;
 * 3. SEUL un clic appelle POST /api/agent/actions/confirm, qui revérifie : jeton valide et non expiré, usage
 *    unique (mise à jour atomique), même utilisateur et même organisation, droits AU MOMENT de l'exécution,
 *    empreinte des paramètres identique à celle affichée.
 * Jamais proposées : paiement, abonnement, suppression, réception, litige, envoi vers une autre organisation,
 * identité ou sécurité (aucun type ci-dessous ne le permet).
 */
export const ACTION_TTL_MINUTES = 15;

export type ActionType = "draft_lot" | "republish" | "alert" | "need" | "follow_source" | "notification_setting" | "support_ticket";

const PARAM_SCHEMAS = {
  draft_lot: z.object({ titre: z.string(), matiere: z.string(), forme: z.string().optional(), poids_kg: z.number().positive(), prix_tonne_eur: z.number().min(0).optional() }),
  republish: z.object({ lot_id: z.uuid() }),
  alert: z.object({ matiere: z.string(), forme: z.string().optional(), rayon_km: z.number().int().min(5).max(500), min_kg: z.number().positive().optional(), max_prix_tonne_eur: z.number().positive().optional(), frequence: z.enum(["immediate", "daily"]) }),
  need: z.object({ nom: z.string(), matiere: z.string(), quantite_kg: z.number().positive(), periode_semaines: z.number().int().min(1).max(52) }),
  follow_source: z.object({ flow_id: z.uuid() }),
  notification_setting: z.object({ reglage: z.enum(["conseils_chuti", "frequence_alertes"]), valeur: z.enum(["on", "off", "immediate", "daily"]) }),
  support_ticket: z.object({ resume: z.string().min(5).max(1000), page: z.string().nullable() }),
} satisfies Record<ActionType, z.ZodType>;

/** JSON canonique (clés triées) → empreinte stable des paramètres. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.keys(v as object)
      .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  return JSON.stringify(v);
}
export const paramsHash = (type: string, params: unknown) => createHash("sha256").update(`${type}\n${canonical(params)}`).digest("hex");

export async function proposeAction(ctx: AgentCtx, type: ActionType, params: unknown, summary: string): Promise<ToolResult> {
  if (!ctx.userId) return { ok: false, error: "login_required", message: "Il faut être connecté pour cela." };
  const p = PARAM_SCHEMAS[type].parse(params);
  const token = randomToken();
  const ph = paramsHash(type, p);
  const db = await getDb();
  const row = await db.one<{ id: string; expires_at: string }>(
    `insert into agent_actions(user_id, organization_id, conversation_id, type, params, params_hash, summary, token_hash, expires_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8, now() + ($9 || ' minutes')::interval) returning id, expires_at`,
    [ctx.userId, ctx.orgId, ctx.conversationId, type, JSON.stringify(p), ph, summary, sha256(token), String(ACTION_TTL_MINUTES)],
  );
  await db.query("insert into agent_events(kind, mode, user_id, organization_id, topic) values ('action', 'proposed', $1, $2, $3)", [ctx.userId, ctx.orgId, type]).catch(() => undefined);
  return {
    ok: true,
    data: { action_proposee: summary, statut: "en attente de confirmation par l'utilisateur (bouton Confirmer)" },
    cards: [{ type: "action", id: row!.id, token, action: type, summary, expiresAt: new Date(row!.expires_at).toISOString(), paramsHash: ph }],
  };
}

export class ActionRejected extends Error {
  constructor(
    public code: "invalid" | "expired" | "used" | "tampered" | "forbidden",
    message: string,
  ) {
    super(message);
  }
}

export const ConfirmSchema = z.object({ id: z.uuid(), token: z.string().min(20).max(200), paramsHash: z.string().regex(/^[0-9a-f]{64}$/), decision: z.enum(["confirm", "cancel"]).default("confirm") });

export interface Session {
  userId: string;
  orgId: string | null;
}

/** Exécution après clic. Le jeton est consommé atomiquement AVANT l'exécution (usage unique, idempotent). */
export async function confirmAction(s: Session, raw: unknown): Promise<{ status: "executed" | "cancelled"; message: string; link?: string }> {
  const input = ConfirmSchema.parse(raw);
  const db = await getDb();
  const a = await db.one<{ id: string; user_id: string; organization_id: string | null; type: ActionType; params: unknown; params_hash: string; token_hash: string; status: string; expired: boolean }>(
    "select id, user_id, organization_id, type, params, params_hash, token_hash, status, expires_at < now() as expired from agent_actions where id = $1",
    [input.id],
  );
  if (!a || a.token_hash !== sha256(input.token) || a.user_id !== s.userId) throw new ActionRejected("invalid", "Action introuvable ou jeton invalide.");
  if (a.organization_id !== s.orgId) throw new ActionRejected("forbidden", "Cette action a été préparée pour une autre organisation active.");
  if (a.status !== "proposed") throw new ActionRejected("used", "Cette action a déjà été traitée.");
  if (a.expired) {
    await db.query("update agent_actions set status = 'expired' where id = $1 and status = 'proposed'", [a.id]);
    throw new ActionRejected("expired", "Cette proposition a expiré : redemandez-la à Chuti.");
  }
  // Paramètres affichés = paramètres exécutés : l'empreinte reçue doit correspondre à celle des paramètres stockés.
  const params = PARAM_SCHEMAS[a.type].parse(a.params);
  if (input.paramsHash !== a.params_hash || paramsHash(a.type, params) !== a.params_hash) throw new ActionRejected("tampered", "Les paramètres ne correspondent pas à ceux affichés.");

  // Consommation atomique du jeton (deux clics simultanés : un seul passe)
  const claimed = await db.one<{ id: string }>(
    `update agent_actions set status = $2, executed_at = now() where id = $1 and status = 'proposed' and expires_at > now() returning id`,
    [a.id, input.decision === "cancel" ? "cancelled" : "executed"],
  );
  if (!claimed) throw new ActionRejected("used", "Cette action a déjà été traitée.");
  if (input.decision === "cancel") return { status: "cancelled", message: "Action annulée." };

  try {
    const res = await execute(a.type, params as never, s);
    await db.query("update agent_actions set result = $2 where id = $1", [a.id, JSON.stringify({ ok: true, ref: res.ref ?? null })]);
    await audit("agent.action_executed", { userId: s.userId, orgId: s.orgId, targetType: "agent_action", targetId: a.id, details: { type: a.type, params_hash: a.params_hash, initiated_by: "agent" } });
    return { status: "executed", message: res.message, link: res.link };
  } catch (e) {
    const msg = e instanceof Error && /[éèàç]/.test(e.message) ? e.message : "L'action n'a pas pu être réalisée.";
    await db.query("update agent_actions set status = 'failed', result = $2 where id = $1", [a.id, JSON.stringify({ ok: false, error: msg.slice(0, 200) })]);
    log.warn("agent.action_failed", { type: a.type, error: e instanceof Error ? e.name : "unknown" });
    throw new ActionRejected("forbidden", msg);
  }
}

async function execute(type: ActionType, p: Record<string, never>, s: Session): Promise<{ message: string; link?: string; ref?: string }> {
  const db = await getDb();
  const needOrg = () => {
    if (!s.orgId) throw new Error("Aucune organisation active.");
    return s.orgId;
  };
  const org = async () => db.one<{ can_sell: boolean; can_buy: boolean; lat: number | null; lng: number | null; status: string }>("select can_sell, can_buy, lat, lng, status from organizations where id = $1", [needOrg()]);
  switch (type) {
    case "draft_lot": {
      const o = await org();
      if (!o?.can_sell) throw new Error("Votre organisation n'est pas inscrite comme vendeur.");
      const v = p as unknown as z.infer<(typeof PARAM_SCHEMAS)["draft_lot"]> & Record<string, unknown>;
      const lot = await createLot(
        s.orgId!,
        { title: v.titre, material: v.matiere, form: v.forme ?? null, estimated_weight_kg: v.poids_kg, price_per_t_eur: v.prix_tonne_eur ?? null, publish: false },
        { source: "manuel", userId: s.userId, enforceSpecs: false },
      );
      const id = (lot as { id: string }).id;
      await db.query("update lots set agent_draft = true where id = $1 and seller_org_id = $2", [id, s.orgId]);
      return { message: "Brouillon créé. Il n'est pas publié : complétez les photos et la fiche, puis publiez-le vous-même.", link: `/app/vendre/lots/${id}`, ref: id };
    }
    case "republish": {
      const v = p as unknown as { lot_id: string };
      const lot = await duplicateLot(needOrg(), v.lot_id, { userId: s.userId });
      await db.query("update lots set agent_draft = true where id = $1 and seller_org_id = $2", [lot.id, s.orgId]);
      return { message: "Brouillon de remise en vente créé : reconfirmez les photos, la quantité et les déclarations avant de publier.", link: `/app/vendre/lots/${lot.id}/remettre`, ref: lot.id };
    }
    case "alert": {
      const o = await org();
      if (!o?.can_buy) throw new Error("Votre organisation n'est pas inscrite comme acheteur.");
      if (o.lat == null || o.lng == null) throw new Error("Complétez l'adresse de votre organisation pour créer une alerte.");
      const v = p as unknown as z.infer<(typeof PARAM_SCHEMAS)["alert"]>;
      const r = await db.one<{ id: string }>(
        "insert into buyer_alerts(organization_id, material, form, lat, lng, radius_km, min_kg, max_price_per_t_cents, frequency) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id",
        [s.orgId, v.matiere, v.forme ?? null, o.lat, o.lng, v.rayon_km, v.min_kg ?? null, v.max_prix_tonne_eur != null ? Math.round(v.max_prix_tonne_eur * 100) : null, v.frequence],
      );
      return { message: "Alerte créée.", link: "/app/acheter/alertes", ref: r?.id };
    }
    case "need": {
      // Droits revérifiés AU MOMENT de l'exécution (saveNeed appelle requireForecast)
      const ent = await getEntitlements(needOrg());
      if (!ent.canForecast) throw new Error("Les prévisions ne sont plus incluses dans votre formule.");
      const v = p as unknown as z.infer<(typeof PARAM_SCHEMAS)["need"]>;
      const input = NeedSchema.parse({ name: v.nom, material: v.matiere, qty_kg_per_period: v.quantite_kg, period_weeks: v.periode_semaines, reaction_days: 7, tolerance_pct: 10, radius_km: 50 });
      const id = await saveNeed(s.orgId!, input, undefined, s.userId);
      return { message: "Besoin créé. Choisissez maintenant les sources régulières à suivre.", link: `/app/acheter/approvisionnement/${id}`, ref: id };
    }
    case "follow_source": {
      const v = p as unknown as { flow_id: string };
      await setFollow(needOrg(), v.flow_id, true);
      return { message: "Source suivie : vous serez prévenu à chaque nouveau lot.", link: `/app/acheter/sources/${v.flow_id}` };
    }
    case "notification_setting": {
      const v = p as unknown as z.infer<(typeof PARAM_SCHEMAS)["notification_setting"]>;
      if (v.reglage === "conseils_chuti") {
        await db.query("update users set agent_tips = $2 where id = $1", [s.userId, v.valeur === "on"]);
        return { message: v.valeur === "on" ? "Conseils de Chuti activés." : "Conseils de Chuti désactivés." };
      }
      await db.query("update buyer_alerts set frequency = $2, updated_at = now() where organization_id = $1", [needOrg(), v.valeur]);
      return { message: "Fréquence des alertes mise à jour.", link: "/app/acheter/alertes" };
    }
    case "support_ticket": {
      const v = p as unknown as z.infer<(typeof PARAM_SCHEMAS)["support_ticket"]>;
      const r = await db.one<{ id: string }>(
        "insert into support_tickets(user_id, organization_id, summary, context, initiated_by) values ($1,$2,$3,$4,'agent') returning id",
        [s.userId, s.orgId, v.resume, JSON.stringify({ page: v.page })],
      );
      await notifyTeam(r!.id, v.resume, v.page);
      return { message: "Message envoyé à l'équipe. Elle vous répondra par e-mail.", ref: r?.id };
    }
  }
}

export async function notifyTeam(ticketId: string, summary: string, page: string | null) {
  const to = process.env.SUPPORT_EMAIL;
  if (!to) return;
  const esc = (t: string) => t.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]!);
  await sendEmail(to, "Nouveau message via Chuti", emailLayout("Nouveau message (support)", `<p>${esc(summary)}</p><p>Page : ${esc(page ?? "—")}</p><p>Ticket ${ticketId}</p>`)).catch(() => undefined);
}
