import "server-only";
import { z } from "zod";
import { getDb, type Queryable } from "./db";
import { createLot, type LotRow } from "./lots";
import { suggestPrice } from "./pricing-service";
import { getEntitlements } from "./entitlements";
import { loadSpecRefs } from "./specs";
import { audit, notify } from "./notify";
import { dropUnconfirmedPhotos } from "./photos";
import { BusinessError } from "./transactions";
import { computeFees, lotTotalCents } from "@/lib/pricing";
import { defsFor, validateSpecs, type SpecIssue } from "@/lib/specs";
import { isPurchasable, pendingChecks, priceDelta, republishInput, type RepublishChecks } from "@/lib/republish";

/**
 * Remettre en vente un lot précédent (chantier M) : duplication en brouillon « à confirmer », jamais de publication
 * automatique. Photos et documents sont partagés par référence (même fichier, nouvelle ligne) ; un fichier n'est
 * effacé que lorsqu'aucune ligne ne le référence plus, ce qui ne casse jamais le lot d'origine.
 */
type Lot = LotRow & { republish_checks: RepublishChecks | null; source_lot_id: string | null; available_from: string | null; external_ref: string | null };

/** Limites anti-spam d'annonces (par organisation). */
export const DUPLICATE_LIMITS = { perMinute: 20, perDay: 200 };
export const MAX_MULTI = 30;

async function ownLot(orgId: string, id: string, q: Queryable): Promise<Lot> {
  if (!z.string().uuid().safeParse(id).success) throw new BusinessError("Lot introuvable.");
  const lot = await q.one<Lot>("select * from lots where id = $1 and seller_org_id = $2", [id, orgId]);
  if (!lot) throw new BusinessError("Lot introuvable.");
  return lot;
}

export interface DuplicateOptions {
  userId?: string;
  /** Date de mise en ligne prévue (dépôt prévisionnel), au plus 90 jours. */
  availableFrom?: Date | null;
  /** Surcharges (API) : poids, prix, description… validées par createLot. */
  overrides?: Record<string, unknown>;
}

export async function duplicateLot(orgId: string, sourceId: string, opts: DuplicateOptions = {}, q?: Queryable): Promise<Lot> {
  const run = async (tx: Queryable) => {
    const src = await ownLot(orgId, sourceId, tx);
    if (opts.availableFrom) {
      const t = opts.availableFrom.getTime();
      if (!(t > Date.now() - 86400_000 && t < Date.now() + 90 * 86400_000)) throw new BusinessError("Date de disponibilité : entre aujourd'hui et 90 jours.");
    }
    const docs = await tx.query<{ id: string }>("select id from lot_documents where lot_id = $1", [src.id]);
    const { input, checks } = republishInput(src, { hasDocuments: docs.length > 0, overrides: opts.overrides });
    // Revalidation contre les définitions ACTUELLES : une valeur devenue invalide (liste modifiée, borne resserrée)
    // n'est pas reprise et est listée « à corriger » au lieu de bloquer la duplication.
    const refs = await loadSpecRefs(tx);
    const v = validateSpecs(defsFor(refs.defs, input.material, input.condition), input.specs, { enforceRequired: false });
    input.specs = v.specs;
    input.spec_provenance = Object.fromEntries(Object.entries(input.spec_provenance).filter(([k]) => k in v.specs));
    if (v.errors.length) checks.spec_drift = v.errors;
    const lot = await createLot(orgId, input, { source: src.source === "manuel" ? "manuel" : (src.source as "photo" | "excel" | "api"), userId: opts.userId }, tx);
    await tx.query("update lots set source_lot_id = $2, available_from = $3, republish_checks = $4, updated_at = now() where id = $1", [
      lot.id,
      src.id,
      opts.availableFrom ?? null,
      JSON.stringify(checks),
    ]);
    await tx.query(
      `insert into lot_photos(lot_id, organization_id, storage_path, base_key, position, width, height, blur, content_hash, hints, copied_from_lot_id, confirmed, uploaded_by)
       select $1, organization_id, storage_path, base_key, position, width, height, blur, content_hash, hints, lot_id, false, $3
       from lot_photos where lot_id = $2 order by position`,
      [lot.id, src.id, opts.userId ?? null],
    );
    await tx.query(
      `insert into lot_documents(lot_id, organization_id, kind, storage_path, filename, mime, size_bytes, justifies, confirmed, copied_from, demo, created_by)
       select $1, organization_id, kind, storage_path, filename, mime, size_bytes, justifies, false, id, demo, $3 from lot_documents where lot_id = $2`,
      [lot.id, src.id, opts.userId ?? null],
    );
    await audit("lot.duplicate", { userId: opts.userId, orgId, targetType: "lot", targetId: lot.id, details: { from: src.id, from_reference: src.reference, available_from: opts.availableFrom ?? null }, q: tx });
    return (await tx.one<Lot>("select * from lots where id = $1", [lot.id]))!;
  };
  return q ? run(q) : (await getDb()).tx(run);
}

/** Sélection multiple (formules Volume / Connecté) : N brouillons, tout ou rien. */
export async function duplicateMany(orgId: string, ids: string[], opts: DuplicateOptions = {}) {
  if (!(await getEntitlements(orgId)).canExcelImport) throw new BusinessError("La remise en vente de plusieurs lots à la fois est incluse dans les formules Volume et Connecté.");
  const uniq = [...new Set(ids)].slice(0, MAX_MULTI);
  if (!uniq.length) throw new BusinessError("Sélectionnez au moins un lot.");
  return (await getDb()).tx(async (q) => {
    const out: Lot[] = [];
    for (const id of uniq) out.push(await duplicateLot(orgId, id, opts, q));
    return out;
  });
}

/** Points photos / documents recalculés depuis la base ; quantité / prix restent des confirmations explicites. */
export async function refreshChecks(lotId: string, q: Queryable): Promise<RepublishChecks | null> {
  const lot = await q.one<{ republish_checks: RepublishChecks | null }>("select republish_checks from lots where id = $1", [lotId]);
  if (!lot?.republish_checks) return null;
  const r = await q.one<{ photos: number; docs: number }>(
    `select (select count(*)::int from lot_photos where lot_id = $1 and confirmed) photos,
            (select count(*)::int from lot_documents where lot_id = $1 and not confirmed and copied_from is not null) docs`,
    [lotId],
  );
  const checks = { ...lot.republish_checks, photos: (r?.photos ?? 0) > 0, documents: (r?.docs ?? 0) === 0 };
  await q.query("update lots set republish_checks = $2 where id = $1", [lotId, JSON.stringify(checks)]);
  return checks;
}

const ConfirmSchema = z.discriminatedUnion("check", [
  z.object({ check: z.literal("photos"), mode: z.enum(["keep", "drop"]) }),
  z.object({ check: z.literal("quantity"), weight_kg: z.coerce.number().positive("Poids invalide").max(1_000_000) }),
  z.object({ check: z.literal("price"), price_per_t_eur: z.coerce.number().nonnegative("Prix invalide").max(100_000) }),
]);

/** Confirme un point de la liste « À confirmer avant de publier ». */
export async function confirmCheck(orgId: string, lotId: string, raw: unknown, userId?: string) {
  const c = ConfirmSchema.parse(raw);
  const db = await getDb();
  return db.tx(async (q) => {
    const lot = await ownLot(orgId, lotId, q);
    if (lot.status !== "brouillon") throw new BusinessError("Ce lot n'est plus un brouillon.");
    if (!lot.republish_checks) throw new BusinessError("Ce lot ne vient pas d'une remise en vente.");
    const checks = { ...lot.republish_checks };
    if (c.check === "photos") {
      if (c.mode === "keep") await q.query("update lot_photos set confirmed = true where lot_id = $1 and copied_from_lot_id is not null", [lotId]);
      else await dropUnconfirmedPhotos(lotId, q);
    } else if (c.check === "quantity") {
      const total = lotTotalCents(c.weight_kg, Number(lot.price_per_t_cents));
      await q.query("update lots set estimated_weight_kg = $2, total_price_cents = $3, actual_weight_kg = null, updated_at = now() where id = $1", [lotId, c.weight_kg, total]);
      checks.quantity = true;
    } else {
      const cents = Math.round(c.price_per_t_eur * 100);
      const total = lotTotalCents(Number(lot.estimated_weight_kg), cents);
      await q.query("update lots set price_per_t_cents = $2, total_price_cents = $3, updated_at = now() where id = $1", [lotId, cents, total]);
      checks.price = true;
    }
    await q.query("update lots set republish_checks = $2 where id = $1", [lotId, JSON.stringify(checks)]);
    await audit("lot.republish_confirm", { userId, orgId, targetType: "lot", targetId: lotId, details: { check: c.check }, q });
    return refreshChecks(lotId, q);
  });
}

/** Repères de prix (M2) : dernier prix vendu de la lignée, prix suggéré actuel, historique du vendeur ; net avec les droits ACTUELS. */
export async function priceReferences(orgId: string, lot: Pick<Lot, "id" | "material" | "form" | "estimated_weight_kg" | "price_per_t_cents" | "republish_checks">, q?: Queryable) {
  const db = q ?? (await getDb());
  const lineage = await lineageIds(lot.id, db);
  const lastSold = await db.one<{ price_per_t_cents: string; sold_at: string }>(
    `select l.price_per_t_cents, t.created_at sold_at from transactions t join lots l on l.id = t.lot_id
     where l.id = any($1::uuid[]) and t.status not in ('en_attente_paiement','annule','rembourse') order by t.created_at desc limit 1`,
    [lineage],
  );
  const history = await db.one<{ avg: string | null; n: number }>(
    `select avg(l.price_per_t_cents)::bigint avg, count(*)::int n from transactions t join lots l on l.id = t.lot_id
     where l.seller_org_id = $1 and l.material = $2 and t.created_at > now() - interval '12 months' and t.status not in ('en_attente_paiement','annule','rembourse')`,
    [orgId, lot.material],
  );
  const sugg = await suggestPrice({ material: lot.material, form: lot.form, weightKg: Number(lot.estimated_weight_kg), sellerOrgId: orgId }, db).catch(() => null);
  const ent = await getEntitlements(orgId, db);
  const price = Number(lot.price_per_t_cents);
  const fees = computeFees(lotTotalCents(Number(lot.estimated_weight_kg), price), { buyerFeeRate: ent.buyerFeeRate, sellerCommissionRate: ent.sellerCommissionRate });
  const previous = lot.republish_checks?.previous?.price_per_t_cents ?? null;
  const suggested = sugg?.suggestedPerTonneCents ?? null;
  return {
    lastSoldPerTonneCents: lastSold ? Number(lastSold.price_per_t_cents) : null,
    lastSoldAt: lastSold?.sold_at ?? null,
    suggestedPerTonneCents: suggested,
    historyAvgPerTonneCents: history?.avg ? Number(history.avg) : null,
    historyCount: history?.n ?? 0,
    /** Écart (%) entre le prix repris et le prix suggéré actuel : alerte au-delà de 10 %. */
    referenceDeltaPct: previous && suggested ? priceDelta(previous, suggested) : null,
    sellerNetCents: fees.sellerNetCents,
    sellerCommissionRate: ent.sellerCommissionRate,
  };
}

/** Tous les lots reliés par filiation (même « modèle ») : racine et descendants. */
export async function lineageIds(lotId: string, q: Queryable): Promise<string[]> {
  const rows = await q.query<{ id: string }>(
    `with recursive up(id, source_lot_id, depth) as (
       select id, source_lot_id, 0 from lots where id = $1
       union all select l.id, l.source_lot_id, up.depth + 1 from lots l join up on l.id = up.source_lot_id where up.depth < 50
     ), root as (select id from up order by depth desc limit 1),
     down(id, depth) as (
       select id, 0 from root
       union all select l.id, down.depth + 1 from lots l join down on l.source_lot_id = down.id where down.depth < 50
     ) select distinct id from down`,
    [lotId],
  );
  return rows.map((r) => r.id);
}

/** « Déjà vendu N fois » sur la lignée. */
export async function soldCount(lotId: string, q?: Queryable): Promise<number> {
  const db = q ?? (await getDb());
  const ids = await lineageIds(lotId, db);
  const r = await db.one<{ n: number }>("select count(*)::int n from transactions where lot_id = any($1::uuid[]) and status not in ('en_attente_paiement','annule','rembourse')", [ids]);
  return r?.n ?? 0;
}

/** Écarts de la fiche reprise par rapport aux définitions ACTUELLES (champ devenu obligatoire, valeur retirée…). */
export async function specDrift(lot: Pick<Lot, "material" | "condition" | "specs">, q?: Queryable): Promise<SpecIssue[]> {
  const refs = await loadSpecRefs(q);
  return validateSpecs(defsFor(refs.defs, lot.material, lot.condition), lot.specs ?? {}, { enforceRequired: true }).errors;
}

export { isPurchasable, pendingChecks };

// ---------------------------------------------------------------------------------------------
// Rappels récurrents : notification avec lien direct, jamais de publication automatique.
// ---------------------------------------------------------------------------------------------
export async function setReminder(orgId: string, sourceId: string, weekday: number | null, userId?: string) {
  const db = await getDb();
  const src = await ownLot(orgId, sourceId, db);
  if (weekday == null) {
    await db.query("delete from republish_reminders where organization_id = $1 and source_lot_id = $2", [orgId, sourceId]);
    return;
  }
  z.number().int().min(0).max(6).parse(weekday);
  const n = await db.one<{ n: number }>("select count(*)::int n from republish_reminders where organization_id = $1", [orgId]);
  if ((n?.n ?? 0) >= 50) throw new BusinessError("50 rappels au maximum.");
  await db.query(
    `insert into republish_reminders(organization_id, source_lot_id, label, weekday, created_by) values ($1,$2,$3,$4,$5)
     on conflict (organization_id, source_lot_id) do update set weekday = excluded.weekday, label = excluded.label, active = true`,
    [orgId, sourceId, src.title.slice(0, 120), weekday, userId ?? null],
  );
}

export async function sendDueReminders(now: Date = new Date()): Promise<number> {
  const db = await getDb();
  const due = await db.query<{ id: string; organization_id: string; source_lot_id: string; label: string }>(
    `update republish_reminders set last_sent_at = $2 where active and weekday = $1 and (last_sent_at is null or last_sent_at < $2::timestamptz - interval '20 hours')
     returning id, organization_id, source_lot_id, label`,
    [now.getDay(), now.toISOString()],
  );
  for (const r of due)
    await notify(r.organization_id, {
      kind: "lot.republish_reminder",
      title: `Remettre en vente : ${r.label}`,
      body: "Votre rappel hebdomadaire. Rien n'est publié sans votre confirmation (photo, quantité, prix).",
      link: `/app/vendre/lots/${r.source_lot_id}/remettre`,
      email: true,
      scope: "sell",
    });
  return due.length;
}
