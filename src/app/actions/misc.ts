"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/server/db";
import { destroySession, hasRecentAuth, requireOrg, requireRecentAuth } from "@/server/auth";
import { runAction, str, withOk } from "@/server/action-utils";
import { audit } from "@/server/notify";
import { geocode } from "@/server/public-apis";
import { billingPortalUrl, cancelPendingDowngrade, changePlan, connectOnboardingUrl, frDate, setRseOption } from "@/server/billing";
import { PLAN_LABELS } from "@/lib/entitlements";
import { revalidatePath } from "next/cache";
import { createApiKey, revokeApiKey } from "@/server/api-keys";
import { chargeConnectorSetupIfDue } from "@/server/billing";
import { generateImpactCertificate } from "@/server/impact-service";
import { getNumber } from "@/server/settings";
import { randomToken } from "@/server/crypto";
import { getEntitlements } from "@/server/entitlements";
import { assertPublicWebhookUrl } from "@/server/net-guard";
import { BusinessError } from "@/server/transactions";
import type { PlanCode } from "@/lib/pricing";
import { cookies } from "next/headers";

export async function markAllReadAction() {
  const ctx = await requireOrg();
  const db = await getDb();
  await db.query("update notifications set read_at = now() where organization_id = $1 and read_at is null", [ctx.org.id]);
  redirect("/app/notifications");
}

const AlertSchema = z.object({
  material: z.enum(["acier", "aluminium", "inox", "cuivre_laiton", "bois", "plastique", "autre"]),
  form: z.string().trim().max(60).optional(),
  radius_km: z.coerce.number().int().min(1).max(300),
  min_kg: z.coerce.number().nonnegative().optional(),
  max_kg: z.coerce.number().nonnegative().optional(),
  max_price: z.coerce.number().nonnegative().optional(),
  frequency: z.enum(["immediate", "daily"]),
});

export async function createAlertAction(fd: FormData) {
  const ctx = await requireOrg();
  await runAction("/app/acheter/alertes", async () => {
    const opt = (k: string) => str(fd, k) || undefined;
    const a = AlertSchema.parse({ material: str(fd, "material"), form: opt("form"), radius_km: str(fd, "radius_km") || (await getNumber("match_radius_km")), min_kg: opt("min_kg"), max_kg: opt("max_kg"), max_price: opt("max_price"), frequency: str(fd, "frequency") || "immediate" });
    let lat = ctx.org.lat;
    let lng = ctx.org.lng;
    const place = str(fd, "place");
    if (place) {
      const g = await geocode(place);
      if (!g) throw new BusinessError("Lieu introuvable.");
      lat = g.lat;
      lng = g.lng;
    }
    if (lat == null || lng == null) throw new BusinessError("Indiquez un lieu (votre adresse n'est pas géolocalisée).");
    const db = await getDb();
    await db.query(
      "insert into buyer_alerts(organization_id, material, form, lat, lng, radius_km, min_kg, max_kg, max_price_per_t_cents, frequency) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
      [ctx.org.id, a.material, a.form ?? null, lat, lng, a.radius_km, a.min_kg ?? null, a.max_kg ?? null, a.max_price != null ? Math.round(a.max_price * 100) : null, a.frequency],
    );
    return withOk("/app/acheter/alertes", "Alerte créée. Vous serez prévenu dès qu'un lot correspondant est publié.");
  });
}

export async function toggleAlertAction(fd: FormData) {
  const ctx = await requireOrg();
  const db = await getDb();
  if (str(fd, "op") === "delete") await db.query("delete from buyer_alerts where id = $1 and organization_id = $2", [str(fd, "id"), ctx.org.id]);
  else await db.query("update buyer_alerts set active = not active, updated_at = now() where id = $1 and organization_id = $2", [str(fd, "id"), ctx.org.id]);
  redirect(str(fd, "back") === "/app/acheter" ? "/app/acheter" : "/app/acheter/alertes");
}

export async function updateOrgAction(fd: FormData) {
  const ctx = await requireOrg();
  await runAction("/app/compte", async () => {
    if (ctx.role !== "owner") throw new BusinessError("Seul le propriétaire peut modifier l'organisation.");
    const address = str(fd, "address");
    const db = await getDb();
    let geo = null;
    if (address && address !== ctx.org.address) {
      geo = await geocode(address);
      if (!geo) throw new BusinessError("Adresse introuvable : vérifiez-la (numéro, rue, code postal, ville).");
    }
    const canSell = fd.get("can_sell") === "on";
    const canBuy = fd.get("can_buy") === "on";
    if (!canSell && !canBuy) throw new BusinessError("Gardez au moins un profil (vendeur ou acheteur).");
    await db.query(
      `update organizations set name = $2, phone = $3, email = $4, can_sell = $5, can_buy = $6,
       address = coalesce($7, address), postal_code = coalesce($8, postal_code), city = coalesce($9, city), lat = coalesce($10, lat), lng = coalesce($11, lng), updated_at = now() where id = $1`,
      [ctx.org.id, str(fd, "name") || ctx.org.name, str(fd, "phone") || null, str(fd, "email") || null, canSell, canBuy, geo?.label ?? null, geo?.postcode ?? null, geo?.city ?? null, geo?.lat ?? null, geo?.lng ?? null],
    );
    if (geo) await db.query("update lots set lat = $2, lng = $3, pickup_city = $4 where seller_org_id = $1 and status in ('brouillon','publie','expire')", [ctx.org.id, geo.lat, geo.lng, geo.city]);
    await audit("org.update", { userId: ctx.user.id, orgId: ctx.org.id });
    return withOk("/app/compte", "Organisation mise à jour.");
  });
}

export async function inviteMemberAction(fd: FormData) {
  const ctx = await requireOrg();
  await runAction("/app/compte", async () => {
    if (ctx.role !== "owner") throw new BusinessError("Seul le propriétaire peut inviter.");
    const email = str(fd, "email").toLowerCase();
    if (!email.includes("@")) throw new BusinessError("E-mail invalide.");
    const db = await getDb();
    let u = await db.one<{ id: string }>("select id from users where email = $1", [email]);
    if (!u) u = await db.one<{ id: string }>("insert into users(email) values ($1) returning id", [email]);
    await db.query("insert into memberships(user_id, organization_id, role) values ($1,$2,'member') on conflict do nothing", [u!.id, ctx.org.id]);
    const { createMagicLink } = await import("@/server/auth");
    const { sendEmail, emailLayout } = await import("@/server/notify");
    const token = await createMagicLink(email);
    await sendEmail(email, `Invitation : ${ctx.org.name} sur La Bonne Chute`, emailLayout(`Vous êtes invité à rejoindre ${ctx.org.name}`, "Cliquez pour vous connecter (lien valable 20 minutes).", `/auth/lien/${token}`));
    await audit("org.invite", { userId: ctx.user.id, orgId: ctx.org.id, details: { email } });
    return withOk("/app/compte", `Invitation envoyée à ${email}.`);
  });
}

export async function connectStripeAction() {
  const ctx = await requireOrg();
  await runAction("/app/compte", async () => (await connectOnboardingUrl(ctx.org, ctx.user.id)).url);
}

export async function changePlanAction(fd: FormData) {
  const ctx = await requireOrg();
  requireRecentAuth(ctx, "/app/abonnement");
  await runAction("/app/abonnement", async () => {
    if (ctx.role !== "owner") throw new BusinessError("Seul le propriétaire peut changer de formule.");
    const plan = str(fd, "plan") as PlanCode;
    if (!["essentiel", "volume", "connecte"].includes(plan)) throw new BusinessError("Formule inconnue.");
    const r = await changePlan(ctx.org, plan, ctx.user.id);
    revalidatePath("/app", "layout");
    if (r.url) return r.url;
    const label = PLAN_LABELS[plan];
    const msg =
      r.kind === "downgrade"
        ? `Changement programmé : vous gardez ${PLAN_LABELS[(await getEntitlements(ctx.org.id)).plan]} jusqu'au ${frDate(r.effectiveAt!)}.`
        : r.kind === "same"
          ? "Changement de formule annulé."
          : `Formule ${label} activée : effet immédiat sur vos prochaines ventes${r.simulated ? " (simulation sans Stripe)" : ""}.`;
    return withOk("/app/abonnement", msg);
  });
}

export async function cancelDowngradeAction() {
  const ctx = await requireOrg();
  requireRecentAuth(ctx, "/app/abonnement");
  await runAction("/app/abonnement", async () => {
    if (ctx.role !== "owner") throw new BusinessError("Seul le propriétaire peut changer de formule.");
    await cancelPendingDowngrade(ctx.org, ctx.user.id);
    revalidatePath("/app", "layout");
    return withOk("/app/abonnement", "Changement annulé : vous conservez votre formule.");
  });
}

/** Changement de formule « en contexte » (tiroir) : pas de redirection, l'appelant rafraîchit la page. */
export async function inlineChangePlanAction(_prev: { ok: boolean; message: string; url?: string; reauth?: boolean } | null, fd: FormData) {
  const ctx = await requireOrg();
  if (!hasRecentAuth(ctx)) return { ok: false, reauth: true, message: "Confirmez votre identité pour changer de formule." };
  try {
    if (ctx.role !== "owner") throw new BusinessError("Seul le propriétaire peut changer de formule.");
    const plan = str(fd, "plan") as PlanCode;
    if (!["volume", "connecte"].includes(plan)) throw new BusinessError("Formule inconnue.");
    const r = await changePlan(ctx.org, plan, ctx.user.id);
    revalidatePath("/app", "layout");
    return { ok: true, message: `Formule ${PLAN_LABELS[plan]} activée.`, url: r.url };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Changement impossible." };
  }
}

export async function rseOptionAction(fd: FormData) {
  const ctx = await requireOrg();
  await setRseOption(ctx.org, str(fd, "enabled") === "1", ctx.user.id);
  revalidatePath("/app", "layout");
  redirect("/app/abonnement?ok=" + encodeURIComponent("Option certificat RSE mise à jour."));
}

export async function billingPortalAction() {
  const ctx = await requireOrg();
  await runAction("/app/abonnement", async () => {
    const url = await billingPortalUrl(ctx.org);
    if (!url) throw new BusinessError("Portail de facturation disponible une fois Stripe configuré et un abonnement souscrit.");
    return url;
  });
}

/** Page de retour des actions API : intégrations ou onglet API de « Déclarer » (chemins internes uniquement). */
function backTo(fd: FormData) {
  const b = str(fd, "back");
  return b === "/app/vendre/declarer?mode=api" ? b : "/app/vendre/integrations";
}

export async function createApiKeyAction(fd: FormData) {
  const ctx = await requireOrg();
  requireRecentAuth(ctx, backTo(fd));
  await runAction(backTo(fd), async () => {
    if (!(await getEntitlements(ctx.org)).canApiErp) throw new BusinessError("L'API est incluse dans la formule Connecté.");
    const key = await createApiKey(ctx.org.id, str(fd, "name") || "Clé API");
    await audit("api_key.create", { userId: ctx.user.id, orgId: ctx.org.id });
    // Activation effective du connecteur : frais d'installation facturés une seule fois (N1, À VALIDER).
    const setup = await chargeConnectorSetupIfDue(ctx.org.id, ctx.user.id);
    // La clé n'est montrée qu'une fois (cookie flash de courte durée, httpOnly).
    (await cookies()).set("lbc_new_key", key, { httpOnly: true, maxAge: 60, path: "/app/vendre", sameSite: "strict" });
    return withOk(backTo(fd), `Clé créée : copiez-la maintenant, elle ne sera plus affichée.${setup.charged ? ` Frais d'installation du connecteur (${(setup.cents / 100).toLocaleString("fr-FR")} €) ${setup.simulated ? "enregistrés (paiement simulé)" : "ajoutés à votre prochaine facture"}.` : ""}`);
  });
}

export async function revokeApiKeyAction(fd: FormData) {
  const ctx = await requireOrg();
  requireRecentAuth(ctx, backTo(fd));
  await revokeApiKey(ctx.org.id, str(fd, "id"));
  await audit("api_key.revoke", { userId: ctx.user.id, orgId: ctx.org.id, targetId: str(fd, "id") });
  redirect(withOk(backTo(fd), "Clé révoquée."));
}

export async function createWebhookAction(fd: FormData) {
  const ctx = await requireOrg();
  await runAction(backTo(fd), async () => {
    if (!(await getEntitlements(ctx.org)).canUseWebhooks) throw new BusinessError("Les webhooks sont inclus dans la formule Connecté.");
    const url = z.string().url("URL invalide").max(500).parse(str(fd, "url"));
    try {
      await assertPublicWebhookUrl(url);
    } catch (e) {
      throw new BusinessError(`Webhook refusé : ${e instanceof Error ? e.message : "URL invalide"}.`);
    }
    const events = fd.getAll("events").map(String).filter((e) => ["lot.sold", "payment.released"].includes(e));
    const db = await getDb();
    const secret = `whsec_${randomToken(24)}`;
    await db.query("insert into webhooks(organization_id, url, secret, events) values ($1,$2,$3,$4)", [ctx.org.id, url, secret, events.length ? events : ["lot.sold", "payment.released"]]);
    await audit("webhook.create", { userId: ctx.user.id, orgId: ctx.org.id, details: { url } });
    // Secret de signature affiché une seule fois (comme les clés API).
    (await cookies()).set("lbc_new_hook", secret, { httpOnly: true, maxAge: 60, path: "/app/vendre", sameSite: "strict" });
    return withOk(backTo(fd), "Webhook ajouté : copiez son secret de signature maintenant.");
  });
}

export async function deleteWebhookAction(fd: FormData) {
  const ctx = await requireOrg();
  const db = await getDb();
  await db.query("delete from webhooks where id = $1 and organization_id = $2", [str(fd, "id"), ctx.org.id]);
  redirect(backTo(fd));
}

export async function generateCertificateAction(fd: FormData) {
  const ctx = await requireOrg();
  await runAction("/app/impact", async () => {
    const from = str(fd, "from");
    const to = str(fd, "to");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) throw new BusinessError("Période invalide.");
    const id = await generateImpactCertificate(ctx.org, from, to);
    await audit("certificate.generate", { userId: ctx.user.id, orgId: ctx.org.id, targetId: id });
    return withOk("/app/impact", `Certificat ${id} généré.`);
  });
}

/** RGPD : suppression du compte utilisateur (les documents légaux de l'organisation sont conservés). */
export async function deleteAccountAction(fd: FormData) {
  const ctx = await requireOrg();
  await runAction("/app/compte", async () => {
    if (str(fd, "confirm") !== "SUPPRIMER") throw new BusinessError("Tapez SUPPRIMER pour confirmer.");
    const db = await getDb();
    const owners = await db.one<{ n: number }>("select count(*)::int as n from memberships where organization_id = $1 and role = 'owner'", [ctx.org.id]);
    if (ctx.role === "owner" && (owners?.n ?? 0) <= 1) {
      const active = await db.one("select 1 from transactions where (buyer_org_id = $1 or seller_org_id = $1) and status in ('en_attente_paiement','paye','a_retirer','livre','receptionne','litige')", [ctx.org.id]);
      if (active) throw new BusinessError("Des transactions sont en cours : terminez-les avant de supprimer le compte.");
      await db.query("update organizations set status = 'suspended', email = null, phone = null, updated_at = now() where id = $1", [ctx.org.id]);
      await db.query("update lots set status = 'annule' where seller_org_id = $1 and status in ('brouillon','publie','expire')", [ctx.org.id]);
    }
    await audit("rgpd.delete_account", { userId: null, orgId: ctx.org.id, details: { user: ctx.user.id } });
    await db.query("delete from users where id = $1", [ctx.user.id]);
    await destroySession();
    return "/?ok=" + encodeURIComponent("Compte supprimé.");
  });
}
