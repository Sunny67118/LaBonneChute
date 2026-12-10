import "server-only";
import { createHmac } from "node:crypto";
import { z } from "zod";
import { getCtx } from "../auth";
import { getEntitlements } from "../entitlements";
import { getDb } from "../db";
import { audiencesFor } from "@/lib/agent/kb";
import { isDemoMode } from "@/lib/demo";
import type { AgentCtx } from "./tools";
import type { PageContext } from "./types";

/** Contexte de page envoyé par le panneau : uniquement des valeurs courtes et non sensibles (Zod). */
const short = z.string().trim().max(80);
export const PageContextSchema = z
  .object({
    path: z.string().trim().max(200).regex(/^\/[\w\-/.%]*$/).optional(),
    mode: z.enum(["sell", "buy"]).nullable().optional(),
    step: short.nullable().optional(),
    lotId: z.uuid().nullable().optional(),
    needId: z.uuid().nullable().optional(),
    flowId: z.uuid().nullable().optional(),
    filters: z.record(z.string().max(30), z.string().max(60)).optional(),
    topic: z.string().trim().max(120).nullable().optional(),
  })
  .default({});

/** Construit le contexte de l'agent à partir de la SESSION (organisation, droits) et du contexte de page. */
export async function buildAgentCtx(page: PageContext, conversationId: string | null = null): Promise<AgentCtx> {
  const ctx = await getCtx();
  const user = ctx?.user ?? null;
  const org = ctx?.org ?? null;
  const ent = org ? await getEntitlements(org) : null;
  // Filtres : on ne garde que des clés connues et sans donnée personnelle
  const filters = Object.fromEntries(Object.entries(page.filters ?? {}).filter(([k]) => /^(matiere|material|forme|form|rayon|radius|q|tri|sort|statut|status|vue|mode)$/.test(k)));
  return {
    userId: user?.id ?? null,
    orgId: org?.id ?? null,
    orgCanSell: Boolean(org?.can_sell),
    orgCanBuy: Boolean(org?.can_buy),
    isAdmin: Boolean(user?.is_admin),
    ent,
    audiences: audiencesFor({ loggedIn: !!user, canForecast: Boolean(ent?.canForecast), isAdmin: Boolean(user?.is_admin) }),
    demo: isDemoMode(),
    page: { ...page, filters },
    conversationId,
  };
}

/** Clé anonyme pour les plafonds des visiteurs : empreinte de l'adresse IP (jamais stockée en clair). */
export function clientKey(req: Request): string {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  return createHmac("sha256", process.env.APP_SECRET || "dev-secret").update(`agent-ip:${ip}`).digest("hex").slice(0, 24);
}

export async function userTipsEnabled(userId: string | null): Promise<boolean> {
  if (!userId) return true;
  const db = await getDb();
  const r = await db.one<{ agent_tips: boolean }>("select agent_tips from users where id = $1", [userId]);
  return r?.agent_tips ?? true;
}
