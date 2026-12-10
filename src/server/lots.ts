import "server-only";
import { assignLotToFlow, notifyFollowers, refreshFlowNow } from "./flows";
import { attachPhotos, countLotPhotos, dropUnconfirmedPhotos, uploadPhoto, MAX_PHOTOS, MIN_PHOTOS } from "./photos";
import { PhotoError } from "./images";
import type { SeedPhoto } from "./seed-photos";
import { z } from "zod";
import { getDb, type Queryable } from "./db";
import { humanRef } from "./crypto";
import { embedderState, embedderWithin, remoteEmbedding } from "./search/embedder";
import { rankLots } from "./search/semantic";
import { getNumber } from "./settings";
import { suggestPrice } from "./pricing-service";
import { audit, notify } from "./notify";
import { assertLotTransition, type LotStatus } from "@/lib/lot-status";
import { lotTotalCents, type PlanCode } from "@/lib/pricing";
import { materialLabel, weight } from "@/lib/format";
import { log } from "./log";
import { SpecError, checkHazard, loadSpecRefs, prepareSpecs, saveLotSpecs, type SpecRefs } from "./specs";
import { defsFor, designationOf, isFilled, isRequired, validateSpecs, type Specs } from "@/lib/specs";
import { UserError } from "@/lib/errors";
import { CHECK_LABELS, pendingChecks, type RepublishChecks } from "@/lib/republish";

export const LotInputSchema = z.object({
  title: z.string().trim().max(140).optional(),
  material: z.enum(["acier", "aluminium", "inox", "cuivre_laiton", "bois", "plastique", "autre"]),
  form: z.string().trim().max(60).optional().nullable(),
  grade: z.string().trim().max(80).optional().nullable(),
  condition: z.enum(["neuf_non_utilise", "chute_propre", "legerement_oxyde", "souille"]).default("chute_propre"),
  dimensions: z.string().trim().max(200).optional().nullable(),
  packaging: z.string().trim().max(200).optional().nullable(),
  description: z.string().trim().max(2000).optional().nullable(),
  estimated_weight_kg: z.coerce.number().positive("Le poids doit être positif").max(1_000_000),
  estimated_weight_min_kg: z.coerce.number().nonnegative().optional().nullable(),
  estimated_weight_max_kg: z.coerce.number().nonnegative().optional().nullable(),
  price_per_t_eur: z.coerce.number().nonnegative().optional().nullable(),
  legal_qualification: z.enum(["a_confirmer", "dechet", "sous_produit"]).default("a_confirmer"),
  pickup_address: z.string().trim().max(300).optional().nullable(),
  external_ref: z.string().trim().max(120).optional().nullable(),
  publish: z.boolean().default(true),
  /** Fiche technique (chantier K) : valeurs par clé de `spec_field_definitions`, validées dynamiquement. */
  specs: z.record(z.string(), z.unknown()).optional().nullable(),
  spec_provenance: z.record(z.string(), z.string()).optional().nullable(),
  /** Déclaration de non-dangerosité, redemandée à chaque publication. */
  non_dangerous: z.preprocess((v) => (v === "true" || v === "1" || v === "oui" ? true : v === "false" || v === "0" || v === "non" ? false : v), z.boolean()).optional(),
  hazard_answers: z.record(z.string(), z.union([z.boolean(), z.string()])).optional().nullable(),
});
export type LotInput = z.infer<typeof LotInputSchema>;

export interface LotRow {
  id: string;
  reference: string;
  seller_org_id: string;
  title: string;
  material: string;
  form: string | null;
  grade: string | null;
  condition: string;
  dimensions: string | null;
  packaging: string | null;
  description: string | null;
  estimated_weight_kg: string;
  estimated_weight_min_kg: string | null;
  estimated_weight_max_kg: string | null;
  actual_weight_kg: string | null;
  price_per_t_cents: string;
  suggested_price_per_t_cents: string | null;
  coefficient: string | null;
  total_price_cents: string;
  pickup_address: string | null;
  pickup_city: string | null;
  lat: number | null;
  lng: number | null;
  status: LotStatus;
  legal_qualification: string;
  source: string;
  ai_prediction: unknown;
  ai_confidence: string | null;
  published_at: string | null;
  expires_at: string | null;
  created_at: string;
  specs?: Record<string, unknown>;
  spec_provenance?: Record<string, string>;
  spec_version?: number;
  completeness?: number;
  spec_label?: "base" | "complete" | "certifiee";
  spec_certified?: boolean;
  spec_designation?: string | null;
}

interface SellerOrg {
  id: string;
  plan: PlanCode;
  subscription_status: string;
  address: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
}

/** Ce qui empêche la publication d'une ligne importée : champs obligatoires manquants, déclaration de non-dangerosité absente. */
export function missingForPublication(refs: SpecRefs, input: { material: string; condition?: string | null; specs?: unknown; non_dangerous?: boolean | null }): string[] {
  const defs = defsFor(refs.defs, input.material, input.condition);
  const { specs } = validateSpecs(defs, input.specs ?? {}, { enforceRequired: false });
  const out = defs.filter((d) => isRequired(d, specs) && !isFilled(specs[d.key])).map((d) => d.label_fr);
  if (input.non_dangerous !== true) out.push("déclaration de non-dangerosité");
  return out;
}

export async function createLot(
  sellerOrgId: string,
  raw: unknown,
  opts: {
    source: "photo" | "excel" | "api" | "manuel";
    aiPrediction?: unknown;
    aiConfidence?: number;
    importBatchId?: string;
    userId?: string;
    /** Photos téléversées en attente (parcours photo), dans l'ordre : la première est la couverture. */
    photoIds?: string[];
    /** Photos importées par URL (Excel / API), déjà téléchargées. */
    photoBuffers?: { url: string; buf: Buffer }[];
    /** Jeu d'essai : photos de démonstration partagées. */
    seedPhotos?: SeedPhoto[];
    /** Champs obligatoires de la fiche et déclaration de non-dangerosité exigés à la publication (défaut : sauf source « manuel »). */
    enforceSpecs?: boolean;
    /** Import Excel / API : fiche incomplète ou non-dangerosité non déclarée → brouillon « à compléter » au lieu d'un refus. */
    draftIfIncomplete?: boolean;
  },
  q?: Queryable,
) {
  const input = LotInputSchema.parse(raw);
  const db = q ?? (await getDb());
  const refs = await loadSpecRefs(db);
  // Jeu de démonstration (photos partagées) et saisie interne « manuel » : fiche complétée à part (seed-specs.ts).
  let enforce = input.publish && (opts.enforceSpecs ?? (opts.source !== "manuel" && !opts.seedPhotos));
  if (enforce && opts.draftIfIncomplete && missingForPublication(refs, input).length) {
    input.publish = false;
    enforce = false;
  }
  const prepared = prepareSpecs(
    refs,
    { material: input.material, condition: input.condition, weightKg: input.estimated_weight_kg },
    { specs: input.specs ?? {}, provenance: input.spec_provenance ?? {} },
    { enforceRequired: enforce },
  );
  if (prepared.errors.length) throw new SpecError(prepared.errors, enforce ? "Fiche technique incomplète" : "Fiche technique invalide");
  // Garde-fou « déchet dangereux » : une réponse positive bloque toujours ; la déclaration est exigée pour publier.
  const hazardAnswers = enforce
    ? checkHazard(refs, input.material, { declared: input.non_dangerous, answers: input.hazard_answers })
    : input.hazard_answers && Object.values(input.hazard_answers).some((v) => v === true || v === "oui")
      ? checkHazard(refs, input.material, { declared: true, answers: input.hazard_answers })
      : null;
  const hazardDeclared = enforce || input.non_dangerous === true;
  if (!input.grade) input.grade = designationOf(prepared.specs) ?? null;
  const org = await db.one<SellerOrg>("select id, plan, subscription_status, address, city, lat, lng from organizations where id = $1", [sellerOrgId]);
  if (!org) throw new Error("Organisation introuvable");
  const sugg = await suggestPrice(
    {
      material: input.material,
      form: input.form,
      weightKg: input.estimated_weight_kg,
      sellerOrgId: org.id,
      pricePerTonneCents: input.price_per_t_eur != null ? Math.round(input.price_per_t_eur * 100) : null,
    },
    db,
  );
  const pricePerT = sugg.pricePerTonneCents ?? 0;
  if (input.publish && pricePerT <= 0) throw new Error("Indiquez un prix à la tonne (aucun prix de référence pour cette matière).");
  const title =
    input.title ||
    `${materialLabel(input.material)}${input.form ? ` — ${input.form}` : ""}${input.grade ? ` ${input.grade}` : ""} (${weight(input.estimated_weight_kg)})`;
  const ref = humanRef("LOT");
  const lot = await db.one<LotRow>(
    `insert into lots(reference, seller_org_id, title, material, form, grade, condition, dimensions, packaging, description,
      estimated_weight_kg, estimated_weight_min_kg, estimated_weight_max_kg, price_per_t_cents, suggested_price_per_t_cents, coefficient,
      total_price_cents, pickup_address, pickup_city, lat, lng, status, legal_qualification, source, ai_prediction, ai_confidence,
      import_batch_id, external_ref, hazard_declared_at, hazard_answers)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,'brouillon',$22,$23,$24,$25,$26,$27,
       case when $28::boolean then now() else null end, $29)
     returning *`,
    [
      ref,
      sellerOrgId,
      title,
      input.material,
      input.form ?? null,
      input.grade ?? null,
      input.condition,
      input.dimensions ?? null,
      input.packaging ?? null,
      input.description ?? null,
      input.estimated_weight_kg,
      input.estimated_weight_min_kg ?? null,
      input.estimated_weight_max_kg ?? null,
      pricePerT,
      sugg.suggestedPerTonneCents,
      sugg.suggestedPerTonneCents && sugg.coefficientBase ? Math.round((pricePerT / sugg.coefficientBase) * 1000) / 1000 : null,
      lotTotalCents(input.estimated_weight_kg, pricePerT),
      input.pickup_address || org.address,
      org.city,
      org.lat,
      org.lng,
      input.legal_qualification,
      opts.source,
      opts.aiPrediction ? JSON.stringify(opts.aiPrediction) : null,
      opts.aiConfidence ?? null,
      opts.importBatchId ?? null,
      input.external_ref ?? null,
      hazardDeclared,
      hazardAnswers ? JSON.stringify(hazardAnswers) : null,
    ],
  );
  if (!lot) throw new Error("Création du lot impossible");
  // Fiche technique : version 1 (provenance, complétude, colonnes normalisées par déclencheur).
  await saveLotSpecs(lot.id, { specs: prepared.specs, provenance: prepared.provenance }, { enforceRequired: false, userId: opts.userId }, db);
  let photos = 0;
  if (opts.photoIds?.length) photos += await attachPhotos(sellerOrgId, lot.id, opts.photoIds, db);
  for (const b of opts.photoBuffers ?? []) {
    if (photos >= MAX_PHOTOS) break;
    await uploadPhoto(sellerOrgId, opts.userId ?? null, b.buf, { lotId: lot.id, sourceUrl: b.url }, db);
    photos++;
  }
  for (const [i, sp] of (opts.seedPhotos ?? []).entries()) {
    await db.query(
      "insert into lot_photos(lot_id, organization_id, storage_path, base_key, position, width, height, blur, content_hash, hints) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
      [lot.id, sellerOrgId, sp.storage_path, sp.base_key, i, sp.width, sp.height, sp.blur, sp.content_hash, JSON.stringify(sp.hints)],
    );
    photos++;
  }
  await audit("lot.create", { userId: opts.userId, orgId: sellerOrgId, targetType: "lot", targetId: lot.id, details: { source: opts.source, photos }, q: db });
  if (input.publish && photos < MIN_PHOTOS) {
    // Import Excel : la ligne n'est pas perdue, le lot reste en brouillon jusqu'à l'ajout d'une photo.
    if (opts.source === "excel") return lot;
    throw new PhotoError("Au moins une photo est obligatoire pour publier un lot (1 à 8).");
  }
  if (input.publish) return publishLot(lot.id, db, { enforce });
  return (await db.one<LotRow>("select * from lots where id = $1", [lot.id]))!;
}

export async function setLotStatus(lotId: string, to: LotStatus, q?: Queryable) {
  const db = q ?? (await getDb());
  const lot = await db.one<LotRow>("select * from lots where id = $1 for update", [lotId]);
  if (!lot) throw new Error("Lot introuvable");
  assertLotTransition(lot.status, to);
  return (await db.one<LotRow>("update lots set status = $2, updated_at = now() where id = $1 returning *", [lotId, to]))!;
}

/**
 * Publication. `enforce` (par défaut) : fiche technique complète sur ses champs obligatoires et déclaration de
 * non-dangerosité enregistrée pour cette publication (elle est effacée à chaque duplication / remise en vente).
 */
export async function publishLot(lotId: string, q?: Queryable, opts: { enforce?: boolean } = {}) {
  const db = q ?? (await getDb());
  const lot = await db.one<LotRow & { specs: Specs; hazard_declared_at: string | null; available_from: string | null; republish_checks: RepublishChecks | null }>("select * from lots where id = $1", [lotId]);
  if (!lot) throw new Error("Lot introuvable");

  if (lot.lat == null || lot.lng == null) throw new Error("Adresse d'enlèvement non géolocalisée : complétez l'adresse de l'organisation.");
  assertLotTransition(lot.status, "publie");
  if ((await countLotPhotos(lotId, db, { confirmedOnly: true })) < MIN_PHOTOS)
    throw new PhotoError(
      lot.republish_checks
        ? "Confirmez au moins une photo reprise du lot précédent, ou ajoutez une photo récente, avant de publier."
        : "Ajoutez au moins une photo avant de publier ce lot.",
    );
  // Remise en vente (chantier M) : quantité, prix et documents doivent être confirmés explicitement.
  if (lot.republish_checks) {
    const d = await db.one<{ n: number }>("select count(*)::int n from lot_documents where lot_id = $1 and not confirmed and copied_from is not null", [lotId]);
    lot.republish_checks = { ...lot.republish_checks, documents: (d?.n ?? 0) === 0 };
  }
  const pending = pendingChecks(lot.republish_checks).filter((c) => c !== "photos");
  if (pending.length) throw new UserError(`À confirmer avant de publier : ${pending.map((c) => CHECK_LABELS[c].toLowerCase()).join(", ")}.`);
  // Les photos reprises non confirmées ne sont jamais montrées à l'acheteur.
  if (lot.republish_checks) await dropUnconfirmedPhotos(lotId, db);
  if (opts.enforce ?? lot.source !== "manuel") {
    const refs = await loadSpecRefs(db);
    const { errors } = validateSpecs(defsFor(refs.defs, lot.material, lot.condition), lot.specs ?? {}, { enforceRequired: true });
    if (errors.length) throw new SpecError(errors, "Complétez la fiche technique avant de publier");
    if (!lot.hazard_declared_at) throw new UserError("Renouvelez la déclaration de non-dangerosité pour publier ce lot.");
  }
  const days = await getNumber("lot_expiry_days", db);
  const updated = (await db.one<LotRow>(
    `update lots set status = 'publie', published_at = coalesce(published_at, now()), expires_at = now() + ($2 || ' days')::interval,
     reminder_sent_at = null, updated_at = now() where id = $1 returning *`,
    [lotId, String(days)],
  ))!;
  await alertBuyers(updated, db).catch((e) => log.error("matching.alert_failed", { lotId, error: String(e) }));
  // Flux récurrent (chantier L1) : rattachement automatique, corrigeable par le vendeur ; prévision rafraîchie.
  await assignLotToFlow(lotId, db)
    .then(async (flowId) => {
      if (!flowId) return;
      await refreshFlowNow(flowId, db);
      await notifyFollowers(flowId, lotId, db);
    })
    .catch((e) => log.error("flows.assign_failed", { lotId, error: String(e).slice(0, 200) }));
  return updated;
}

export interface EligibleBuyer {
  alert_id: string;
  organization_id: string;
  name: string;
  distance_km: number;
  frequency: "immediate" | "daily";
  purchases: number;
  score: number;
}

/**
 * Acheteurs éligibles pour un lot : alertes actives sur la matière, dans leur rayon (distance ≤ rayon),
 * fourchettes quantité / prix respectées. Tri par pertinence : proximité, forme recherchée, historique d'achat.
 */
export async function findEligibleBuyers(lot: Pick<LotRow, "id" | "seller_org_id" | "material" | "form" | "lat" | "lng" | "estimated_weight_kg" | "price_per_t_cents">, q?: Queryable) {
  const db = q ?? (await getDb());
  if (lot.lat == null || lot.lng == null) return [];
  const rows = await db.query<Omit<EligibleBuyer, "score"> & { form_match: boolean }>(
    `select a.id as alert_id, o.id as organization_id, o.name, a.frequency,
            distance_km(a.lat, a.lng, $1, $2) as distance_km,
            (a.form is not null and a.form = $7) as form_match,
            (select count(*)::int from transactions t where t.buyer_org_id = o.id and t.status not in ('annule')) as purchases
     from buyer_alerts a join organizations o on o.id = a.organization_id
     where a.active and o.can_buy and o.status = 'active' and o.id <> $3 and a.material = $4
       and distance_km(a.lat, a.lng, $1, $2) <= a.radius_km
       and (a.min_kg is null or $5 >= a.min_kg) and (a.max_kg is null or $5 <= a.max_kg)
       and (a.max_price_per_t_cents is null or $6 <= a.max_price_per_t_cents)
       and (a.form is null or a.form = $7)`,
    [lot.lat, lot.lng, lot.seller_org_id, lot.material, Number(lot.estimated_weight_kg), Number(lot.price_per_t_cents), lot.form],
  );
  // Une organisation peut avoir plusieurs alertes : on garde la plus proche.
  const best = new Map<string, EligibleBuyer>();
  for (const r of rows) {
    const score = Math.round((100 - Math.min(100, r.distance_km * 2) + (r.form_match ? 15 : 0) + Math.min(20, r.purchases * 4)) * 10) / 10;
    const cur = best.get(r.organization_id);
    if (!cur || r.distance_km < cur.distance_km) best.set(r.organization_id, { ...r, distance_km: Number(r.distance_km), score });
  }
  return [...best.values()].sort((a, b) => b.score - a.score);
}

async function alertBuyers(lot: LotRow, db: Queryable) {
  const buyers = await findEligibleBuyers(lot, db);
  for (const b of buyers) {
    if (b.frequency !== "immediate") continue;
    await notify(
      b.organization_id,
      {
        kind: "alert.match",
        title: `Nouveau lot à ${Math.round(b.distance_km)} km : ${lot.title}`,
        body: `${materialLabel(lot.material)} — ${weight(lot.estimated_weight_kg)} — ${(Number(lot.price_per_t_cents) / 100).toFixed(0)} €/t`,
        link: `/catalogue/${lot.id}`,
        email: true,
      },
      db,
    );
  }
  return buyers.length;
}

export interface CatalogFilters {
  material?: string;
  form?: string;
  condition?: string;
  minKg?: number;
  maxKg?: number;
  maxPricePerT?: number;
  maxDistanceKm?: number;
  q?: string;
  /** Facettes de la fiche technique (clés validées contre les définitions « filterable » par l'appelant). */
  spec?: Record<string, { eq?: string; min?: number; max?: number }>;
  certified?: boolean;
  minCompleteness?: number;
}

type CatalogOpts = { sort?: string; favoritesOf?: string; onlyFavorites?: boolean; semantic?: boolean };

/**
 * Catalogue avec recherche intelligente : si une requête texte est saisie et que le modèle d'embeddings est prêt,
 * les lots filtrés (matière, distance, prix…) sont classés par pertinence ; sinon, recherche par mots-clés.
 */
export async function catalogSearch(
  origin: { lat: number; lng: number } | null,
  f: CatalogFilters,
  excludeOrgId?: string,
  opts: CatalogOpts = {},
): Promise<{ lots: (CatalogRow & { relevance?: number })[]; mode: "semantique" | "mots-cles" | null }> {
  const text = f.q?.trim();
  if (text && opts.semantic !== false) {
    const emb = await embedderWithin(embedderState() === "ready" ? 0 : 2500);
    if (emb) {
      try {
        const rows = await queryCatalog(origin, { ...f, q: undefined }, excludeOrgId, opts, 1000);
        // Distant (Vercel) : la recherche n'indexe qu'un petit lot de manquants ; le reste l'est au réveil du modèle.
        const ranked = await rankLots(rows, text, emb, await getDb(), remoteEmbedding() ? 48 : 500);
        const explicitSort = opts.sort && opts.sort !== "pertinence";
        let lots: (CatalogRow & { relevance?: number })[] = ranked;
        if (explicitSort) {
          const rel = new Map(ranked.map((r) => [r.id, r.relevance]));
          lots = rows.filter((r) => rel.has(r.id)).map((r) => ({ ...r, relevance: rel.get(r.id) }));
        }
        return { lots: lots.slice(0, 200), mode: "semantique" };
      } catch (e) {
        log.warn("search.semantic_failed", { error: String((e as Error).message).slice(0, 200) });
      }
    }
  }
  return { lots: await queryCatalog(origin, f, excludeOrgId, opts), mode: text ? "mots-cles" : null };
}

/** Catalogue public des lots publiés, avec distance depuis le point de l'acheteur. Coordonnées floutées. */
export async function searchCatalog(origin: { lat: number; lng: number } | null, f: CatalogFilters, excludeOrgId?: string, opts: CatalogOpts = {}) {
  return (await catalogSearch(origin, f, excludeOrgId, opts)).lots;
}

export type CatalogRow = LotRow & { distance_km: number | null; seller_name: string; seller_verified: boolean; rating: number | null; photo: string | null; photo_blur: string | null; new_mid: string | null; favorite: boolean };

async function queryCatalog(
  origin: { lat: number; lng: number } | null,
  f: CatalogFilters,
  excludeOrgId?: string,
  opts: CatalogOpts = {},
  limit = 200,
): Promise<CatalogRow[]> {
  const db = await getDb();
  const params: unknown[] = [origin?.lat ?? null, origin?.lng ?? null];
  const where = ["l.status = 'publie'"];
  const add = (sql: string, v: unknown) => {
    params.push(v);
    where.push(sql.replace("?", `$${params.length}`));
  };
  if (f.material) add("l.material = ?", f.material);
  if (f.form) add("l.form = ?", f.form);
  if (f.condition) add("l.condition = ?", f.condition);
  if (f.minKg) add("l.estimated_weight_kg >= ?", f.minKg);
  if (f.maxKg) add("l.estimated_weight_kg <= ?", f.maxKg);
  if (f.maxPricePerT) add("l.price_per_t_cents <= ?", Math.round(f.maxPricePerT * 100));
  if (f.q) {
    // Recherche tolérante : chaque mot doit apparaître dans le titre, la description, la désignation ou la fiche.
    for (const tok of f.q.split(/\s+/).filter((t) => t.length > 0).slice(0, 8)) {
      params.push(`%${tok}%`);
      where.push(`(l.title || ' ' || coalesce(l.description, '') || ' ' || coalesce(l.spec_designation, '') || ' ' || l.specs::text) ilike $${params.length}`);
    }
  }
  for (const [key, c] of Object.entries(f.spec ?? {})) {
    if (!/^[a-z0-9_]{1,40}$/.test(key)) continue;
    params.push(key);
    const k = `$${params.length}`;
    if (c.eq != null && c.eq !== "") {
      params.push(c.eq);
      const v = `$${params.length}`;
      // Valeur simple, élément d'une liste, ou désignation saisie librement (recherche tolérante).
      where.push(`(l.specs ->> ${k} ilike ${v} or (jsonb_typeof(l.specs -> ${k}) = 'array' and l.specs -> ${k} @> jsonb_build_array(${v}::text)) or (${k} in ('nuance','alliage','designation','essence') and coalesce(l.spec_designation, '') ilike '%' || ${v} || '%'))`);
    }
    if (c.min != null && Number.isFinite(c.min)) {
      params.push(c.min);
      where.push(`lbc_spec_bound(l.specs, ${k}, 'max') >= $${params.length}`);
    }
    if (c.max != null && Number.isFinite(c.max)) {
      params.push(c.max);
      where.push(`lbc_spec_bound(l.specs, ${k}, 'min') <= $${params.length}`);
    }
  }
  if (f.certified) where.push("l.spec_certified");
  if (f.minCompleteness) add("l.completeness >= ?", f.minCompleteness);
  if (excludeOrgId) add("l.seller_org_id <> ?", excludeOrgId);
  if (origin && f.maxDistanceKm) add("distance_km($1, $2, l.lat, l.lng) <= ?", f.maxDistanceKm);
  params.push(opts.favoritesOf ?? null);
  const fav = `$${params.length}::uuid`;
  if (opts.onlyFavorites) where.push(`exists (select 1 from favorites fv where fv.lot_id = l.id and fv.organization_id = ${fav})`);
  const order =
    opts.sort === "prix"
      ? "l.total_price_cents asc"
      : opts.sort === "prix_t"
        ? "l.price_per_t_cents asc"
        : opts.sort === "recent"
          ? "l.published_at desc nulls last"
          : !origin
            ? // Tri par défaut : une fiche plus complète gagne jusqu'à ~4 jours d'ancienneté (visibilité, K4).
              "l.published_at + (l.completeness * interval '1 hour') desc nulls last"
            : // Tri par défaut : une fiche plus complète compte comme jusqu'à 10 km plus proche.
              "(distance_km($1, $2, l.lat, l.lng) - l.completeness / 10.0) asc nulls last, l.published_at desc";
  return db.query<CatalogRow>(
    `select l.*, round(l.lat::numeric, 2)::float as lat, round(l.lng::numeric, 2)::float as lng,
            case when $1::float is null then null else distance_km($1, $2, l.lat, l.lng) end as distance_km,
            o.name as seller_name, (o.verification_status = 'verified') as seller_verified,
            (select avg(score)::float from ratings r where r.rated_org_id = o.id) as rating,
            (select storage_path from lot_photos p where p.lot_id = l.id order by position limit 1) as photo,
            (select blur from lot_photos p where p.lot_id = l.id order by position limit 1) as photo_blur,
            (select (rp.new_price_min_eur_t + rp.new_price_max_eur_t) / 2.0 from reference_prices rp where rp.material = l.material and rp.form is null limit 1) as new_mid,
            (${fav} is not null and exists (select 1 from favorites fv where fv.lot_id = l.id and fv.organization_id = ${fav})) as favorite
     from lots l join organizations o on o.id = l.seller_org_id
     where ${where.join(" and ")}
     order by ${order}
     limit ${Math.min(1000, Math.max(1, Math.floor(limit)))}`,
    params,
  );
}
