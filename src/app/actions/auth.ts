"use server";
import { UserError } from "@/lib/errors";
import { headers } from "next/headers";
import { z } from "zod";
import { getDb } from "@/server/db";
import {
  completeMfa,
  createMagicLink,
  createSession,
  destroyAllSessions,
  destroySession,
  getPendingMfa,
  markReauth,
  getCtx,
  hashPassword,
  requireUser,
  setActiveOrg,
  verifyPassword,
} from "@/server/auth";
import { runAction, str } from "@/server/action-utils";
import { emailLayout, sendEmail, audit } from "@/server/notify";
import { geocode, isValidSiret, lookupSiret } from "@/server/public-apis";
import { rateLimit } from "@/server/rate-limit";
import { decrypt, randomToken, sha256 } from "@/server/crypto";
import { MIN_PASSWORD_LENGTH, assertStrongPassword } from "@/server/passwords";
import { verifyTotp } from "@/lib/totp";
import { redirect } from "next/navigation";

async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
}

const safeNext = (n: string) => (n.startsWith("/") && !n.startsWith("//") ? n : "/app");

/** Message UNIQUE pour tout échec de connexion : pas d'énumération des comptes ni de l'état de verrouillage. */
const LOGIN_FAILED = "E-mail ou mot de passe incorrect, ou trop de tentatives. Réessayez dans quelques minutes.";
// Empreinte factice : le temps de réponse est le même que le compte existe ou non.
const DUMMY_HASH = "$2b$10$H4Y88qmCjdTRRh5jWS/6YezduVZxdiwUEuuosA.mIbkKoaiejry0q";

/** Verrouillage progressif : 5 échecs → 1 min, puis 2, 4, 8… jusqu'à 60 min. */
export async function lockMinutesAfter(failures: number) {
  return failures < 5 ? 0 : Math.min(60, 2 ** (failures - 5));
}

export async function loginAction(fd: FormData) {
  const next = safeNext(str(fd, "next"));
  await runAction(`/connexion?next=${encodeURIComponent(next)}`, async () => {
    const email = str(fd, "email").toLowerCase().slice(0, 200);
    const password = str(fd, "password").slice(0, 200);
    const ip = await clientIp();
    const okIp = await rateLimit(`login:ip:${ip}`, 20, 600);
    const okEmail = await rateLimit(`login:email:${email}`, 10, 900);
    const db = await getDb();
    const u = await db.one<{ id: string; password_hash: string | null; failed_logins: number; locked_until: string | null; totp_enabled: boolean }>(
      "select id, password_hash, failed_logins, locked_until, totp_enabled from users where email = $1",
      [email],
    );
    const valid = await verifyPassword(password, u?.password_hash ?? DUMMY_HASH);
    const locked = u?.locked_until != null && new Date(u.locked_until).getTime() > Date.now();
    if (!okIp || !okEmail || !u?.password_hash || !valid || locked) {
      if (u && !locked) {
        const n = u.failed_logins + 1;
        const mins = await lockMinutesAfter(n);
        await db.query("update users set failed_logins = $2, locked_until = case when $3 > 0 then now() + make_interval(mins => $3) else locked_until end where id = $1", [u.id, n, mins]);
        if (mins > 0) await audit("auth.locked", { userId: u.id, details: { failures: n, minutes: mins } });
      }
      await audit("auth.login_failed", { details: { ip_hash: sha256(ip).slice(0, 16) } });
      throw new UserError(LOGIN_FAILED);
    }
    await db.query("update users set failed_logins = 0, locked_until = null where id = $1", [u.id]);
    if (u.totp_enabled) {
      await createSession(u.id, { mfaPending: true });
      return `/connexion/2fa?next=${encodeURIComponent(next)}`;
    }
    await createSession(u.id);
    await audit("auth.login", { userId: u.id });
    return next;
  });
}

export async function verifyMfaAction(fd: FormData) {
  const next = safeNext(str(fd, "next"));
  await runAction(`/connexion/2fa?next=${encodeURIComponent(next)}`, async () => {
    const pending = await getPendingMfa();
    if (!pending) return "/connexion?erreur=" + encodeURIComponent("Session expirée : reconnectez-vous.");
    if (!(await rateLimit(`mfa:${pending.userId}`, 6, 600))) throw new UserError("Trop de tentatives. Reconnectez-vous dans quelques minutes.");
    const db = await getDb();
    const u = await db.one<{ totp_secret_enc: string | null; totp_last_step: string | null }>("select totp_secret_enc, totp_last_step from users where id = $1", [pending.userId]);
    const step = u?.totp_secret_enc ? verifyTotp(decrypt(u.totp_secret_enc), str(fd, "code"), Date.now(), u.totp_last_step == null ? null : Number(u.totp_last_step)) : null;
    if (step == null) throw new UserError("Code incorrect ou expiré.");
    await db.query("update users set totp_last_step = $2 where id = $1", [pending.userId, step]);
    await completeMfa(pending.userId);
    await audit("auth.login", { userId: pending.userId, details: { mfa: true } });
    return next;
  });
}

export async function magicLinkAction(fd: FormData) {
  const next = safeNext(str(fd, "next"));
  await runAction("/connexion", async () => {
    const email = str(fd, "email").toLowerCase().slice(0, 200);
    if (!email.includes("@")) throw new UserError("Indiquez une adresse e-mail valide.");
    const generic = `/connexion?ok=${encodeURIComponent("Si un compte existe pour cette adresse, un lien de connexion vient d'être envoyé (en mode démo : voir Admin → E-mails).")}`;
    // Limitation silencieuse : même réponse, aucun e-mail envoyé au-delà du quota.
    if (!(await rateLimit(`magic:${email}`, 5, 900)) || !(await rateLimit(`magic:ip:${await clientIp()}`, 20, 900))) return generic;
    const db = await getDb();
    const u = await db.one("select id from users where email = $1", [email]);
    // Réponse identique que le compte existe ou non (pas d'énumération des comptes).
    if (u) {
      const token = await createMagicLink(email);
      const link = `/auth/lien/${token}?next=${encodeURIComponent(next)}`;
      await sendEmail(email, "Votre lien de connexion La Bonne Chute", emailLayout("Connexion en un clic", "Ce lien est valable 20 minutes et ne peut servir qu'une fois.", link));
    }
    return generic;
  });
}

export async function logoutAction() {
  await destroySession();
  redirect("/connexion?ok=" + encodeURIComponent("Vous êtes déconnecté."));
}

export async function logoutEverywhereAction() {
  const ctx = await requireUser();
  await destroyAllSessions(ctx.user.id);
  await audit("auth.logout_all", { userId: ctx.user.id });
  redirect("/connexion?ok=" + encodeURIComponent("Toutes vos sessions ont été fermées."));
}

/** Réauthentification (mot de passe ou code TOTP) avant une action sensible. */
export async function reauthAction(fd: FormData) {
  const next = safeNext(str(fd, "next"));
  const ctx = await requireUser();
  await runAction(`/reauth?next=${encodeURIComponent(next)}`, async () => {
    if (!(await rateLimit(`reauth:${ctx.user.id}`, 8, 600))) throw new UserError("Trop de tentatives. Réessayez dans quelques minutes.");
    const db = await getDb();
    const u = await db.one<{ password_hash: string | null; totp_enabled: boolean; totp_secret_enc: string | null; totp_last_step: string | null }>(
      "select password_hash, totp_enabled, totp_secret_enc, totp_last_step from users where id = $1",
      [ctx.user.id],
    );
    const code = str(fd, "code");
    let ok = false;
    if (code && u?.totp_enabled && u.totp_secret_enc) {
      const step = verifyTotp(decrypt(u.totp_secret_enc), code, Date.now(), u.totp_last_step == null ? null : Number(u.totp_last_step));
      if (step != null) {
        ok = true;
        await db.query("update users set totp_last_step = $2 where id = $1", [ctx.user.id, step]);
      }
    } else if (u?.password_hash) ok = await verifyPassword(str(fd, "password"), u.password_hash);
    if (!ok) throw new UserError("Vérification échouée.");
    await markReauth(ctx.sessionId);
    await audit("auth.reauth", { userId: ctx.user.id });
    return next;
  });
}

export async function switchOrgAction(fd: FormData) {
  const ctx = await requireUser();
  const id = str(fd, "orgId");
  if (ctx.orgs.some((o) => o.id === id)) await setActiveOrg(id);
  redirect(str(fd, "next") === "/app/vendre/declarer" ? "/app/vendre/declarer" : "/app");
}

const SignupSchema = z.object({
  email: z.string().trim().toLowerCase().email("Adresse e-mail invalide"),
  password: z.string().min(MIN_PASSWORD_LENGTH, `Mot de passe : ${MIN_PASSWORD_LENGTH} caractères minimum`).max(200),
  full_name: z.string().trim().min(2, "Indiquez votre nom").max(100),
});

const OrgSchema = z.object({
  siret: z.string().transform((s) => s.replace(/\s/g, "")).refine(isValidSiret, "SIRET invalide (14 chiffres)"),
  name: z.string().trim().min(2, "Raison sociale requise").max(160),
  address: z.string().trim().min(5, "Adresse requise").max(300),
  naf: z.string().trim().max(10).optional(),
  can_sell: z.boolean(),
  can_buy: z.boolean(),
});

async function createOrganization(userId: string, fd: FormData) {
  const o = OrgSchema.parse({
    siret: str(fd, "siret"),
    name: str(fd, "org_name"),
    address: str(fd, "address"),
    naf: str(fd, "naf") || undefined,
    can_sell: fd.get("can_sell") === "on",
    can_buy: fd.get("can_buy") === "on",
  });
  if (!o.can_sell && !o.can_buy) throw new UserError("Cochez au moins « je vends » ou « j'achète ».");
  const db = await getDb();
  const exists = await db.one("select 1 from organizations where siret = $1", [o.siret]);
  if (exists) throw new UserError("Une organisation existe déjà avec ce SIRET : demandez à son propriétaire de vous inviter.");
  const [company, geo] = await Promise.all([lookupSiret(o.siret), geocode(o.address)]);
  const verified = company && company.active && company.name ? "verified" : "manual_review";
  const lat = geo?.lat ?? company?.lat ?? null;
  const lng = geo?.lng ?? company?.lng ?? null;
  const region = lat != null ? await db.one<{ id: string }>("select id from regions where is_open and distance_km(center_lat, center_lng, $1, $2) <= radius_km order by distance_km(center_lat, center_lng, $1, $2) limit 1", [lat, lng]) : null;
  const org = await db.one<{ id: string }>(
    `insert into organizations(name, siret, naf_code, address, postal_code, city, lat, lng, can_sell, can_buy, verification_status, region_id, qr_token)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning id`,
    [o.name, o.siret, o.naf ?? company?.naf ?? null, geo?.label ?? o.address, geo?.postcode ?? company?.postalCode ?? null, geo?.city ?? company?.city ?? null, lat, lng, o.can_sell, o.can_buy, verified, region?.id ?? null, randomToken(12)],
  );
  await db.query("insert into memberships(user_id, organization_id, role) values ($1,$2,'owner')", [userId, org!.id]);
  await audit("org.create", { userId, orgId: org!.id, details: { verification: verified } });
  await setActiveOrg(org!.id);
  return { orgId: org!.id, geocoded: lat != null };
}

export async function signupAction(fd: FormData) {
  await runAction("/inscription", async () => {
    if (!(await rateLimit(`signup:${await clientIp()}`, 10, 3600))) throw new UserError("Trop d'inscriptions depuis cette adresse. Réessayez plus tard.");
    if (fd.get("cgu") !== "on") throw new UserError("Vous devez accepter les CGU.");
    const u = SignupSchema.parse({ email: str(fd, "email"), password: str(fd, "password"), full_name: str(fd, "full_name") });
    const db = await getDb();
    if (await db.one("select 1 from users where email = $1", [u.email])) {
      // Pas de confirmation explicite de l'existence du compte : on prévient le titulaire par e-mail.
      await sendEmail(u.email, "Tentative d'inscription avec votre adresse", emailLayout("Vous avez déjà un compte", "Quelqu'un (peut-être vous) a tenté de créer un compte avec cette adresse. Si c'est vous, connectez-vous ou demandez un lien de connexion.", "/connexion"));
      throw new UserError("Inscription impossible avec ces informations. Si vous avez déjà un compte, connectez-vous ou demandez un lien de connexion.");
    }
    await assertStrongPassword(u.password, u.email);
    // Validation de l'organisation avant de créer l'utilisateur (erreurs regroupées)
    OrgSchema.parse({
      siret: str(fd, "siret"),
      name: str(fd, "org_name"),
      address: str(fd, "address"),
      can_sell: fd.get("can_sell") === "on",
      can_buy: fd.get("can_buy") === "on",
    });
    const user = await db.one<{ id: string }>("insert into users(email, password_hash, full_name, consent_ai_logging) values ($1,$2,$3,$4) returning id", [
      u.email,
      await hashPassword(u.password),
      u.full_name,
      fd.get("consent_ai") === "on",
    ]);
    await createSession(user!.id);
    const r = await createOrganization(user!.id, fd);
    // Espace d'arrivée : celui choisi à l'inscription (vente prioritaire pour « les deux »).
    await db.query("update users set last_mode = $2 where id = $1", [user!.id, fd.get("can_sell") === "on" ? "sell" : "buy"]);
    return r.geocoded ? "/onboarding?etape=pret" : "/app/compte?erreur=" + encodeURIComponent("Adresse non trouvée : corrigez-la pour activer la mise en relation locale.");
  });
}

export async function createOrgAction(fd: FormData) {
  const ctx = await requireUser();
  await runAction("/onboarding", async () => {
    await createOrganization(ctx.user.id, fd);
    return "/onboarding?etape=pret";
  });
}

export async function currentUserEmail() {
  return (await getCtx())?.user.email ?? null;
}
