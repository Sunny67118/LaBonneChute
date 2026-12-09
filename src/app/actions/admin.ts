"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/server/db";
import { requireAdmin, requireRecentAuth } from "@/server/auth";
import { adminForcePlan } from "@/server/billing";
import type { PlanCode } from "@/lib/pricing";
import { runAction, str, withOk } from "@/server/action-utils";
import { audit, notify } from "@/server/notify";
import { releasePayment, resolveDispute, BusinessError } from "@/server/transactions";
import { geocode } from "@/server/public-apis";

const numOrNull = (v: string) => (v === "" ? null : Number(v.replace(",", ".")));

export async function adminOrgAction(fd: FormData) {
  const ctx = await requireAdmin();
  const id = str(fd, "id");
  const op = str(fd, "op");
  if (op === "suspend" || op === "reject") requireRecentAuth(ctx, "/admin/organisations");
  await runAction("/admin/organisations", async () => {
    const db = await getDb();
    const sets: Record<string, string> = {
      verify: "verification_status = 'verified'",
      reject: "verification_status = 'rejected'",
      suspend: "status = 'suspended'",
      reactivate: "status = 'active'",
    };
    if (!sets[op]) throw new BusinessError("Action inconnue");
    await db.query(`update organizations set ${sets[op]}, updated_at = now() where id = $1`, [id]);
    if (op === "verify") await notify(id, { kind: "org.verified", title: "Votre entreprise est vérifiée", body: "Le badge « vendeur vérifié » apparaît sur vos annonces.", email: true });
    if (op === "suspend") await db.query("update lots set status = 'annule' where seller_org_id = $1 and status = 'publie'", [id]);
    await audit(`admin.org.${op}`, { userId: ctx.user.id, orgId: id, targetType: "organization", targetId: id });
    return withOk("/admin/organisations", "Organisation mise à jour.");
  });
}

export async function adminReleaseAction(fd: FormData) {
  const ctx = await requireAdmin();
  const id = str(fd, "id");
  requireRecentAuth(ctx, "/admin/transactions");
  await runAction("/admin/transactions", async () => {
    const r = await releasePayment(id, { force: str(fd, "force") === "1", byAdmin: ctx.user.id });
    if (!r.released) throw new BusinessError(r.reason ?? "Libération impossible");
    return withOk("/admin/transactions", "Paiement libéré.");
  });
}

export async function resolveDisputeAction(fd: FormData) {
  const ctx = await requireAdmin();
  requireRecentAuth(ctx, "/admin/litiges");
  await runAction("/admin/litiges", async () => {
    const outcome = str(fd, "outcome") as "remboursement" | "partiel" | "liberation";
    if (!["remboursement", "partiel", "liberation"].includes(outcome)) throw new BusinessError("Décision invalide");
    const note = str(fd, "note");
    if (note.length < 5) throw new BusinessError("Motivez la décision.");
    await resolveDispute({ disputeId: str(fd, "id"), adminUserId: ctx.user.id, outcome, refundCents: Math.round(Number(str(fd, "refund_eur").replace(",", ".") || 0) * 100), note });
    return withOk("/admin/litiges", "Litige arbitré.");
  });
}

export async function disputeArbitrageAction(fd: FormData) {
  const ctx = await requireAdmin();
  const db = await getDb();
  await db.query("update disputes set status = 'en_arbitrage', updated_at = now() where id = $1 and status = 'ouvert'", [str(fd, "id")]);
  await audit("admin.dispute.arbitrage", { userId: ctx.user.id, targetType: "dispute", targetId: str(fd, "id") });
  revalidatePath("/admin/litiges");
}

export async function matchingContactAction(fd: FormData) {
  const ctx = await requireAdmin();
  await runAction("/admin/matching", async () => {
    const db = await getDb();
    const lotId = str(fd, "lot_id");
    const buyer = str(fd, "buyer_org_id") || null;
    const channel = str(fd, "channel") || "notification";
    await db.query("insert into matching_contacts(lot_id, buyer_org_id, admin_user_id, channel, note) values ($1,$2,$3,$4,$5)", [lotId, buyer, ctx.user.id, channel, str(fd, "note") || null]);
    if (buyer && channel === "notification") {
      const lot = await db.one<{ title: string }>("select title from lots where id = $1", [lotId]);
      await notify(buyer, { kind: "matching.suggestion", title: `L'équipe vous suggère un lot : ${lot?.title}`, body: "Ce lot correspond à vos recherches. Jetez-y un œil !", link: `/catalogue/${lotId}`, email: true });
    }
    await audit("admin.matching.contact", { userId: ctx.user.id, targetType: "lot", targetId: lotId, details: { buyer, channel } });
    return withOk("/admin/matching", "Contact enregistré.");
  });
}

export async function refPriceAction(fd: FormData) {
  const ctx = await requireAdmin();
  await runAction("/admin/referentiels", async () => {
    const db = await getDb();
    const id = str(fd, "id");
    const vals = [numOrNull(str(fd, "new_min")), numOrNull(str(fd, "new_max")), numOrNull(str(fd, "rec_min")), numOrNull(str(fd, "rec_max")), str(fd, "warning") || null, str(fd, "source") || null, str(fd, "status") === "valide" ? "valide" : "a_valider"];
    if (id) {
      const before = await db.one("select * from reference_prices where id = $1", [id]);
      await db.query("update reference_prices set new_price_min_eur_t=$2, new_price_max_eur_t=$3, recycler_price_min_eur_t=$4, recycler_price_max_eur_t=$5, warning=$6, source=$7, status=$8, source_date=current_date, updated_at=now() where id = $1", [id, ...vals]);
      await audit("admin.reference_price.update", { userId: ctx.user.id, targetType: "reference_price", targetId: id, details: { before } });
    } else {
      await db.query("insert into reference_prices(material, form, new_price_min_eur_t, new_price_max_eur_t, recycler_price_min_eur_t, recycler_price_max_eur_t, warning, source, status, source_date) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,current_date)", [str(fd, "material"), str(fd, "form") || null, ...vals]);
      await audit("admin.reference_price.create", { userId: ctx.user.id, details: { material: str(fd, "material") } });
    }
    return withOk("/admin/referentiels", "Prix de référence enregistré.");
  });
}

export async function emissionFactorAction(fd: FormData) {
  const ctx = await requireAdmin();
  await runAction("/admin/referentiels", async () => {
    const db = await getDb();
    const factor = numOrNull(str(fd, "factor"));
    const source = str(fd, "source");
    if (factor != null && source.length < 3) throw new BusinessError("Un facteur doit être sourcé (ex. Base Empreinte ADEME, identifiant, date).");
    await db.query("update emission_factors set factor_kgco2e_per_t = $2, source = $3, source_date = $4, status = $5, updated_at = now() where id = $1", [
      str(fd, "id"), factor, source || null, str(fd, "date") || null, str(fd, "status") === "valide" ? "valide" : "a_valider",
    ]);
    await audit("admin.emission_factor.update", { userId: ctx.user.id, targetId: str(fd, "id"), details: { factor, source } });
    return withOk("/admin/referentiels", "Facteur d'émission enregistré.");
  });
}

export async function planAction(fd: FormData) {
  const ctx = await requireAdmin();
  await runAction("/admin/referentiels", async () => {
    const db = await getDb();
    await db.query("update plans set monthly_price_cents = $2, setup_fee_cents = $3, seller_commission_rate = $4, stripe_price_id = $5, updated_at = now() where code = $1", [
      str(fd, "code"), Math.round(Number(str(fd, "monthly_eur")) * 100), Math.round(Number(str(fd, "setup_eur")) * 100), Number(str(fd, "commission_pct")) / 100, str(fd, "stripe_price_id") || null,
    ]);
    await audit("admin.plan.update", { userId: ctx.user.id, targetId: str(fd, "code") });
    return withOk("/admin/referentiels", "Grille tarifaire enregistrée.");
  });
}

export async function settingAction(fd: FormData) {
  const ctx = await requireAdmin();
  await runAction("/admin/referentiels", async () => {
    const key = str(fd, "key");
    let value: unknown;
    try {
      value = JSON.parse(str(fd, "value"));
    } catch {
      throw new BusinessError("Valeur invalide (format JSON : nombre, true/false, null, \"texte\" ou objet).");
    }
    const db = await getDb();
    await db.query("update settings set value = $2, updated_at = now() where key = $1", [key, JSON.stringify(value)]);
    await audit("admin.setting.update", { userId: ctx.user.id, targetId: key, details: { value } });
    return withOk("/admin/referentiels", `Paramètre « ${key} » mis à jour.`);
  });
}

export async function regionAction(fd: FormData) {
  const ctx = await requireAdmin();
  await runAction("/admin/regions", async () => {
    const db = await getDb();
    if (str(fd, "kind") === "carrier") {
      await db.query("insert into partner_carriers(region_id, name, price_per_km_cents, base_price_cents) values ($1,$2,$3,$4)", [str(fd, "region_id"), str(fd, "name"), Math.round(Number(str(fd, "per_km_eur")) * 100), Math.round(Number(str(fd, "base_eur")) * 100)]);
      await audit("admin.carrier.create", { userId: ctx.user.id, details: { name: str(fd, "name") } });
      return withOk("/admin/regions", "Transporteur ajouté.");
    }
    const name = str(fd, "name");
    const g = await geocode(str(fd, "center") || name);
    const lat = g?.lat ?? numOrNull(str(fd, "lat"));
    const lng = g?.lng ?? numOrNull(str(fd, "lng"));
    if (lat == null || lng == null) throw new BusinessError("Centre introuvable : indiquez une ville ou des coordonnées.");
    const slug = name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-");
    await db.query("insert into regions(name, slug, center_lat, center_lng, radius_km) values ($1,$2,$3,$4,$5)", [name, slug, lat, lng, Number(str(fd, "radius_km") || 80)]);
    await audit("admin.region.open", { userId: ctx.user.id, details: { name } });
    return withOk("/admin/regions", `Région « ${name} » ouverte.`);
  });
}

export async function prospectAction(fd: FormData) {
  const ctx = await requireAdmin();
  await runAction("/admin/prospects", async () => {
    const db = await getDb();
    const id = str(fd, "id");
    if (id) {
      await db.query("update prospects set status = $2, notes = coalesce(nullif($3, ''), notes), updated_at = now() where id = $1", [id, str(fd, "status"), str(fd, "notes")]);
    } else {
      if (!str(fd, "company_name")) throw new BusinessError("Nom de l'entreprise requis");
      await db.query("insert into prospects(company_name, contact_name, city, sector, channel, status, notes) values ($1,$2,$3,$4,$5,$6,$7)", [
        str(fd, "company_name"), str(fd, "contact_name") || null, str(fd, "city") || null, str(fd, "sector") || null, str(fd, "channel") || "autre", str(fd, "status") || "a_visiter", str(fd, "notes") || null,
      ]);
    }
    await audit("admin.prospect.save", { userId: ctx.user.id, targetId: id || undefined });
    return withOk("/admin/prospects", "Prospect enregistré.");
  });
}

export async function legalTextAction(fd: FormData) {
  const ctx = await requireAdmin();
  await runAction("/admin/textes", async () => {
    const db = await getDb();
    await db.query("update legal_texts set title = $2, body = $3, updated_at = now() where slug = $1", [str(fd, "slug"), str(fd, "title"), str(fd, "body")]);
    await audit("admin.legal_text.update", { userId: ctx.user.id, targetId: str(fd, "slug") });
    return withOk("/admin/textes", "Texte enregistré.");
  });
}

/** Forcer une formule (essai, geste commercial) : motif obligatoire, journalisé. */
export async function adminForcePlanAction(fd: FormData) {
  const ctx = await requireAdmin();
  requireRecentAuth(ctx, "/admin/organisations");
  await runAction("/admin/organisations", async () => {
    const plan = str(fd, "plan") as PlanCode;
    if (!["essentiel", "volume", "connecte"].includes(plan)) throw new BusinessError("Formule inconnue");
    await adminForcePlan(str(fd, "id"), plan, { adminId: ctx.user.id, reason: str(fd, "reason"), trialDays: Number(str(fd, "trial_days") || 0) });
    return withOk("/admin/organisations", "Formule appliquée.");
  });
}
