import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { getDb, type Queryable } from "./db";
import { randomToken, sha256 } from "./crypto";
import type { PlanCode } from "@/lib/pricing";
import { isDemoMode } from "@/lib/demo";

const SESSION_COOKIE = "lbc_session";
const ORG_COOKIE = "lbc_org";
const SESSION_DAYS = 30;
/** Expiration par inactivité : 30 min pour un administrateur, 14 jours pour un utilisateur. */
export const ADMIN_IDLE_MINUTES = 30;
const USER_IDLE_DAYS = 14;
/** Réauthentification exigée pour les actions sensibles au-delà de ce délai. */
export const REAUTH_MINUTES = 10;

export interface SessionUser {
  id: string;
  email: string;
  full_name: string | null;
  is_admin: boolean;
  /** Préférence d'interface (mode Vendre / Acheter) — pas un droit. */
  last_mode: "sell" | "buy" | null;
  /** Dernier mode d'ajout utilisé dans « Déclarer des chutes ». */
  last_entry_mode: "photo" | "excel" | "api" | null;
  totp_enabled: boolean;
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
  sessionId: string;
  reauthAt: string | null;
  user: SessionUser;
  org: Org | null;
  role: "owner" | "member" | null;
  orgs: { id: string; name: string }[];
}

export const hashPassword = (p: string) => bcrypt.hash(p, 10);
export const verifyPassword = (p: string, h: string) => bcrypt.compare(p, h);

/**
 * Ouvre une session (rotation : la session précédente du navigateur est supprimée).
 * mfaPending : mot de passe validé mais code TOTP encore attendu — la session ne donne accès à rien.
 */
export async function createSession(userId: string, opts: { mfaPending?: boolean } = {}) {
  const db = await getDb();
  const jar = await cookies();
  const old = jar.get(SESSION_COOKIE)?.value;
  if (old) await db.query("delete from sessions where token_hash = $1", [sha256(old)]);
  const token = randomToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
  const ua = ((await headers()).get("user-agent") ?? "").slice(0, 200);
  await db.query("insert into sessions(user_id, token_hash, expires_at, mfa_pending, reauth_at, user_agent) values ($1,$2,$3,$4,$5,$6)", [
    userId,
    sha256(token),
    expires,
    Boolean(opts.mfaPending),
    opts.mfaPending ? null : new Date(),
    ua,
  ]);
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires,
  });
  // Thème mémorisé en base : appliqué dès la page suivante, sur cet appareil aussi (pas de scintillement : rendu serveur).
  const pref = await db.one<{ theme: string }>("select theme from users where id = $1", [userId]);
  if (pref?.theme) jar.set(THEME_COOKIE, pref.theme, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
}

export const THEME_COOKIE = "lbc_theme";

/** Session en attente du code TOTP (page /connexion/2fa). */
export async function getPendingMfa(): Promise<{ sessionId: string; userId: string; email: string } | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const db = await getDb();
  return db.one<{ sessionId: string; userId: string; email: string }>(
    `select s.id as "sessionId", u.id as "userId", u.email from sessions s join users u on u.id = s.user_id
     where s.token_hash = $1 and s.mfa_pending and s.expires_at > now() and s.created_at > now() - interval '10 minutes'`,
    [sha256(token)],
  );
}

/** Code TOTP validé : la session devient complète (nouveau jeton = rotation). */
export async function completeMfa(userId: string) {
  await createSession(userId);
}

export async function markReauth(sessionId: string) {
  const db = await getDb();
  await db.query("update sessions set reauth_at = now() where id = $1", [sessionId]);
}

/**
 * Actions sensibles (formule, clés API, export, e-mail / mot de passe, actions admin destructrices) :
 * exige une authentification de moins de REAUTH_MINUTES, sinon renvoie vers /reauth puis revient.
 */
export function requireRecentAuth(ctx: Ctx, next: string) {
  const ok = ctx.reauthAt && Date.now() - new Date(ctx.reauthAt).getTime() < REAUTH_MINUTES * 60_000;
  if (!ok) redirect(`/reauth?next=${encodeURIComponent(next.startsWith("/") && !next.startsWith("//") ? next : "/app")}`);
}

export const hasRecentAuth = (ctx: Ctx) => Boolean(ctx.reauthAt && Date.now() - new Date(ctx.reauthAt).getTime() < REAUTH_MINUTES * 60_000);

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

/** « Se déconnecter de tous les appareils » : invalide toutes les sessions de l'utilisateur. */
export async function destroyAllSessions(userId: string) {
  const db = await getDb();
  await db.query("delete from sessions where user_id = $1", [userId]);
  const jar = await cookies();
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

/** Session valide : non expirée, double authentification faite, active récemment (30 min admin / 14 j utilisateur). */
export async function findSession(tokenHash: string, q?: Queryable) {
  const db = q ?? (await getDb());
  return db.one<SessionUser & { session_id: string; reauth_at: string | null; last_seen_at: string }>(
    `select u.id, u.email, u.full_name, u.is_admin, u.last_mode, u.last_entry_mode, u.totp_enabled,
            s.id as session_id, s.reauth_at, s.last_seen_at
     from sessions s join users u on u.id = s.user_id
     where s.token_hash = $1 and s.expires_at > now() and not s.mfa_pending
       and s.last_seen_at > now() - case when u.is_admin then make_interval(mins => $2) else make_interval(days => $3) end`,
    [tokenHash, ADMIN_IDLE_MINUTES, USER_IDLE_DAYS],
  );
}

export const getCtx = cache(async (): Promise<Ctx | null> => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const db = await getDb();
  const row = await findSession(sha256(token), db);
  if (!row) return null;
  const { session_id, reauth_at, last_seen_at, ...user } = row;
  // Activité : mise à jour au plus une fois par minute.
  if (Date.now() - new Date(last_seen_at).getTime() > 60_000) await db.query("update sessions set last_seen_at = now() where id = $1", [session_id]);
  const memberships = await db.query<{ organization_id: string; role: "owner" | "member"; name: string }>(
    `select m.organization_id, m.role, o.name from memberships m join organizations o on o.id = m.organization_id
     where m.user_id = $1 order by (m.role = 'owner') desc, m.created_at`,
    [user.id],
  );
  const wanted = jar.get(ORG_COOKIE)?.value;
  const m = memberships.find((x) => x.organization_id === wanted) ?? memberships[0];
  const org = m ? await loadOrg(m.organization_id) : null;
  return {
    sessionId: session_id,
    reauthAt: reauth_at,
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

/**
 * Administration : rôle vérifié côté serveur + double authentification obligatoire.
 * Exception documentée : en DEMO_MODE, le compte admin@demo reste utilisable sans TOTP (bandeau d'avertissement).
 */
export async function requireAdmin(): Promise<Ctx> {
  const ctx = await requireUser();
  if (!ctx.user.is_admin) redirect("/app");
  if (!ctx.user.totp_enabled && !isDemoMode()) redirect("/compte/securite?admin=1");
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
