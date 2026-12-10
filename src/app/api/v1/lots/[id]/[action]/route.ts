import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiRoute, publicLot } from "@/server/api-v1";
import { getDb } from "@/server/db";
import { publishLot } from "@/server/lots";
import { fetchPhotoUrls, uploadPhoto, dropUnconfirmedPhotos } from "@/server/photos";
import { DUPLICATE_LIMITS, duplicateLot, refreshChecks } from "@/server/republish";
import { checkHazard, loadSpecRefs } from "@/server/specs";
import { rateLimit } from "@/server/rate-limit";
import { pendingChecks } from "@/lib/republish";

/** Surcharges acceptées à la duplication (le reste est repris du lot d'origine et validé par createLot). */
const Overrides = z
  .object({
    estimated_weight_kg: z.number().positive().max(1_000_000).optional(),
    price_per_t_eur: z.number().nonnegative().max(100_000).optional(),
    description: z.string().max(2000).optional(),
    external_ref: z.string().max(120).optional(),
    specs: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

const DuplicateBody = z.object({ overrides: Overrides.optional(), available_from: z.string().date().optional() }).strict();

/** Remise en vente en un appel : chaque point « à confirmer » est fourni explicitement par l'ERP. */
const RepublishBody = z
  .object({
    estimated_weight_kg: z.number().positive().max(1_000_000),
    price_per_t_eur: z.number().nonnegative().max(100_000).optional(),
    photos: z.union([z.literal("keep"), z.array(z.string().url()).min(1).max(8)]),
    documents: z.enum(["keep", "drop"]).default("drop"),
    non_dangerous: z.literal(true, { message: "non_dangerous : la déclaration de non-dangerosité est obligatoire" }),
    hazard_answers: z.record(z.string(), z.boolean()).optional(),
    available_confirmed: z.literal(true, { message: "available_confirmed : confirmez que la matière est disponible" }),
    available_from: z.string().date().optional(),
    specs: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

const notFound = () => NextResponse.json({ error: { code: "not_found", message: "Lot introuvable" } }, { status: 404 });

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string; action: string }> }) {
  const { id, action } = await ctx.params;
  return apiRoute(async (r, org) => {
    if (!z.string().uuid().safeParse(id).success || !["duplicate", "republish"].includes(action)) return notFound();
    if (!(await rateLimit(`dup:m:${org.id}`, DUPLICATE_LIMITS.perMinute, 60)) || !(await rateLimit(`dup:d:${org.id}`, DUPLICATE_LIMITS.perDay, 86400)))
      return NextResponse.json({ error: { code: "rate_limited", message: "Trop de remises en vente rapprochées." } }, { status: 429 });
    const db = await getDb();
    if (!(await db.one("select 1 from lots where id = $1 and seller_org_id = $2", [id, org.id]))) return notFound();
    const raw = await r.json().catch(() => ({}));
    const at = (d?: string) => (d ? new Date(`${d}T06:00:00`) : null);

    if (action === "duplicate") {
      const b = DuplicateBody.parse(raw);
      const lot = await duplicateLot(org.id, id, { overrides: b.overrides, availableFrom: at(b.available_from) });
      return NextResponse.json({ data: { ...publicLot(lot as unknown as Record<string, unknown>), source_lot_id: id, pending_checks: pendingChecks(lot.republish_checks) } }, { status: 201 });
    }

    const b = RepublishBody.parse(raw);
    const buffers = b.photos === "keep" ? [] : await fetchPhotoUrls(b.photos);
    const refs = await loadSpecRefs();
    const lot = await db.tx(async (q) => {
      const draft = await duplicateLot(org.id, id, { overrides: { estimated_weight_kg: b.estimated_weight_kg, ...(b.price_per_t_eur != null ? { price_per_t_eur: b.price_per_t_eur } : {}), ...(b.specs ? { specs: b.specs } : {}) }, availableFrom: at(b.available_from) }, q);
      if (b.photos === "keep") await q.query("update lot_photos set confirmed = true where lot_id = $1", [draft.id]);
      else {
        await dropUnconfirmedPhotos(draft.id, q);
        for (const p of buffers) await uploadPhoto(org.id, null, p.buf, { lotId: draft.id, sourceUrl: p.url }, q);
      }
      if (b.documents === "keep") await q.query("update lot_documents set confirmed = true where lot_id = $1", [draft.id]);
      else await q.query("delete from lot_documents where lot_id = $1 and not confirmed", [draft.id]);
      await q.query("update lots set republish_checks = republish_checks || '{\"quantity\":true,\"price\":true}'::jsonb where id = $1", [draft.id]);
      await refreshChecks(draft.id, q);
      const answers = checkHazard(refs, draft.material, { declared: true, answers: b.hazard_answers ?? {} });
      await q.query("update lots set hazard_declared_at = now(), hazard_answers = $2 where id = $1", [draft.id, JSON.stringify(answers)]);
      return publishLot(draft.id, q, { enforce: true });
    });
    return NextResponse.json({ data: { ...publicLot(lot as unknown as Record<string, unknown>), source_lot_id: id } }, { status: 201 });
  })(req);
}
