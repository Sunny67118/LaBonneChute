"use server";
import { UserError } from "@/lib/errors";
import { headers } from "next/headers";
import { z } from "zod";
import { getDb } from "@/server/db";
import {
  createMagicLink,
  createSession,
  destroySession,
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
import { randomToken } from "@/server/crypto";
import { redirect } from "next/navigation";

async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
}

const safeNext = (n: string) => (n.startsWith("/") && !n.startsWith("//") ? n : "/app");

export async function loginAction(fd: FormData) {
  const next = safeNext(str(fd, "next"));
  await runAction(`/connexion?next=${encodeURIComponent(next)}`, async () => {
    const email = str(fd, "email").toLowerCase();
    if (!(await rateLimit(`login:${await clientIp()}`, 20, 600))) throw new UserError("Trop de tentatives. Réessayez dans quelques minutes.");
    const db = await getDb();
    const u = await db.one<{ id: string; password_hash: string | null }>("select id, password_hash from users where email = $1", [email]);
    if (!u?.password_hash || !(await verifyPassword(str(fd, "password"), u.password_hash))) throw new UserError("E-mail ou mot de passe incorrect.");
    await createSession(u.id);
    await audit("auth.login", { userId: u.id });
    return next;
  });
}

export async function magicLinkAction(fd: FormData) {
  const next = safeNext(str(fd, "next"));
  await runAction("/connexion", async () => {
    const email = str(fd, "email").toLowerCase();
    if (!email.includes("@")) throw new UserError("Indiquez une adresse e-mail valide.");
    if (!(await rateLimit(`magic:${email}`, 5, 900))) throw new UserError("Trop de demandes. Réessayez plus tard.");
    const db = await getDb();
    const u = await db.one("select id from users where email = $1", [email]);
    // Réponse identique que le compte existe ou non (pas d'énumération des comptes).
    if (u) {
      const token = await createMagicLink(email);
      const link = `/auth/lien/${token}?next=${encodeURIComponent(next)}`;
      await sendEmail(email, "Votre lien de connexion La Bonne Chute", emailLayout("Connexion en un clic", "Ce lien est valable 20 minutes et ne peut servir qu'une fois.", link));
    }
    return `/connexion?ok=${encodeURIComponent("Si un compte existe pour cette adresse, un lien de connexion vient d'être envoyé (en mode démo : voir Admin → E-mails).")}`;
  });
}

export async function logoutAction() {
  await destroySession();
  redirect("/");
}

export async function switchOrgAction(fd: FormData) {
  const ctx = await requireUser();
  const id = str(fd, "orgId");
  if (ctx.orgs.some((o) => o.id === id)) await setActiveOrg(id);
  redirect(str(fd, "next") === "/app/vendre/declarer" ? "/app/vendre/declarer" : "/app");
}

const SignupSchema = z.object({
  email: z.string().trim().toLowerCase().email("Adresse e-mail invalide"),
  password: z.string().min(8, "Mot de passe : 8 caractères minimum"),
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
    if (await db.one("select 1 from users where email = $1", [u.email])) throw new UserError("Un compte existe déjà avec cet e-mail. Connectez-vous.");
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
