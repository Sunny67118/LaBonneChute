import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { getDb, type Queryable } from "./db";
import { randomToken, sha256 } from "./crypto";
import type { PlanCode } from "@/lib/pricing";

const SESSION_COOKIE = "lbc_session";
const ORG_COOKIE = "lbc_org";
const SESSION_DAYS = 30;

export interface SessionUser {
  id: string;
  email: string;
  full_name: string | null;
  is_admin: boolean;
  /** Préférence d'interface (mode Vendre / Acheter) — pas un droit. */
  last_mode: "sell" | "buy" | null;
  /** Dernier mode d'ajout utilisé dans « Déclarer des chutes ». */
  last_entry_mode: "photo" | "excel" | "api" | null;
}

export type UiMode = "sell" | "buy";

/** Mode par défaut : préférence mémorisée si l'organisation le permet, sinon le côté disponible. */
export function defaultMode(user: SessionUser, org: Pick<Org, "can_sell" | "can_buy">): UiMode {
  if (user.last_mode === "buy" && org.can_buy) return "buy";
  if (user.last_mode === "sell" && org.can_sell) return "sell";
  return org.can_sell ? "sell" : "buy";
}

export interface Org {
  id: string;
  name: string;
  siret: string | null;
  naf_code: string | null;
  address: string | null;
  postal_code: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  can_sell: boolean;
  can_buy: boolean;
  plan: PlanCode;
  rse_option: boolean;
  subscription_status: string;
  subscription_trial_ends_at: string | null;
  pending_plan: PlanCode | null;
  pending_plan_effective_at: string | null;
  current_period_end: string | null;
  grace_until: string | null;
  trial_used: boolean;
  entitlements_version: number;
  connector_setup_paid: boolean;
  verification_status: string;
  status: string;
  stripe_account_id: string | null;
  stripe_onboarded: boolean;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  qr_token: string | null;
  email: string | null;
  phone: string | null;
  region_id: string | null;
}

export interface Ctx {
  user: SessionUser;
  org: Org | null;
  role: "owner" | "member" | null;
  orgs: { id: string; name: string }[];
}

export const hashPassword = (p: string) => bcrypt.hash(p, 10);
export const verifyPassword = (p: string, h: string) => bcrypt.compare(p, h);

export async function createSession(userId: string) {
  const db = await getDb();
  const token = randomToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await db.query("insert into sessions(user_id, token_hash, expires_at) values ($1,$2,$3)", [userId, sha256(token), expires]);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    const db = await getDb();
    await db.query("delete from sessions where token_hash = $1", [sha256(token)]);
  }
  jar.delete(SESSION_COOKIE);
  jar.delete(ORG_COOKIE);
}

export async function setActiveOrg(orgId: string) {
  const jar = await cookies();
  jar.set(ORG_COOKIE, orgId, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production" });
}

export async function loadOrg(id: string, q?: Queryable): Promise<Org | null> {
  const db = q ?? (await getDb());
  const rows = await db.query<Org>("select * from organizations where id = $1", [id]);
  return rows[0] ?? null;
}

export const getCtx = cache(async (): Promise<Ctx | null> => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const db = await getDb();
  const user = await db.one<SessionUser>(
    `select u.id, u.email, u.full_name, u.is_admin, u.last_mode, u.last_entry_mode from sessions s join users u on u.id = s.user_id
     where s.token_hash = $1 and s.expires_at > now()`,
    [sha256(token)],
  );
  if (!user) return null;
  const memberships = await db.query<{ organization_id: string; role: "owner" | "member"; name: string }>(
    `select m.organization_id, m.role, o.name from memberships m join organizations o on o.id = m.organization_id
     where m.user_id = $1 order by (m.role = 'owner') desc, m.created_at`,
    [user.id],
  );
  const wanted = jar.get(ORG_COOKIE)?.value;
  const m = memberships.find((x) => x.organization_id === wanted) ?? memberships[0];
  const org = m ? await loadOrg(m.organization_id) : null;
  return {
    user,
    org,
    role: m?.role ?? null,
    orgs: memberships.map((x) => ({ id: x.organization_id, name: x.name })),
  };
});

export async function requireUser(): Promise<Ctx> {
  const ctx = await getCtx();
  if (!ctx) redirect("/connexion");
  return ctx;
}

export async function requireOrg(): Promise<Ctx & { org: Org }> {
  const ctx = await requireUser();
  if (!ctx.org) redirect(ctx.user.is_admin ? "/admin" : "/onboarding");
  if (ctx.org.status === "suspended") redirect("/suspendu");
  return ctx as Ctx & { org: Org };
}

export async function requireAdmin(): Promise<Ctx> {
  const ctx = await requireUser();
  if (!ctx.user.is_admin) redirect("/app");
  return ctx;
}

/** Lien magique : crée un jeton à usage unique valable 20 minutes. */
export async function createMagicLink(email: string): Promise<string> {
  const db = await getDb();
  const token = randomToken();
  await db.query("insert into magic_links(email, token_hash, expires_at) values ($1,$2, now() + interval '20 minutes')", [
    email.toLowerCase(),
    sha256(token),
  ]);
  return token;
}

export async function consumeMagicLink(token: string): Promise<string | null> {
  const db = await getDb();
  const row = await db.one<{ email: string }>(
    `update magic_links set used_at = now() where token_hash = $1 and used_at is null and expires_at > now() returning email`,
    [sha256(token)],
  );
  return row?.email ?? null;
}
