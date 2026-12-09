"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/server/db";
import { requireOrg } from "@/server/auth";
import { runAction, str, withOk } from "@/server/action-utils";
import { createLot, publishLot, setLotStatus, LotInputSchema } from "@/server/lots";
import { suggestPrice } from "@/server/pricing-service";
import { lotTotalCents } from "@/lib/pricing";
import { audit } from "@/server/notify";
import { BusinessError } from "@/server/transactions";
import { MAX_PHOTOS, MIN_PHOTOS } from "@/server/photos";

export async function declareLotAction(fd: FormData) {
  const ctx = await requireOrg();
  await runAction("/app/vendre/declarer", async () => {
    if (!ctx.org.can_sell) throw new BusinessError("Profil vendeur requis.");
    let photoIds: string[] = [];
    try {
      photoIds = (JSON.parse(str(fd, "photo_ids") || "[]") as unknown[]).filter((x): x is string => typeof x === "string");
    } catch {
      /* champ altéré : traité comme vide */
    }
    if (photoIds.length < MIN_PHOTOS) throw new BusinessError("Photos obligatoires : ajoutez au moins une photo.");
    if (photoIds.length > MAX_PHOTOS) throw new BusinessError(`${MAX_PHOTOS} photos maximum par lot.`);
    const prediction = JSON.parse(str(fd, "ai_prediction") || "null") as { confiance?: number } | null;
    const publish = str(fd, "publish") === "1";
    const db0 = await getDb();
    const lot = await db0.tx((q) => createLot(
      ctx.org.id,
      {
        material: str(fd, "material"),
        form: str(fd, "form") || null,
        grade: str(fd, "grade") || null,
        condition: str(fd, "condition") || undefined,
        dimensions: str(fd, "dimensions") || null,
        packaging: str(fd, "packaging") || null,
        description: str(fd, "description") || null,
        estimated_weight_kg: str(fd, "estimated_weight_kg"),
        price_per_t_eur: str(fd, "price_per_t_eur") === "" ? null : str(fd, "price_per_t_eur"),
        legal_qualification: str(fd, "legal_qualification") || undefined,
        pickup_address: str(fd, "pickup_address") || null,
        publish,
      },
      { source: "photo", aiPrediction: prediction, aiConfidence: prediction?.confiance, userId: ctx.user.id, photoIds },
      q,
    ));
    // Journal d'amélioration : on garde la correction faite par l'usine (si consentement → prediction_id présent)
    const predictionId = str(fd, "prediction_id");
    if (predictionId) {
      const db = await getDb();
      await db.query("update ai_predictions set lot_id = $2, corrected = $3 where id = $1 and organization_id = $4", [
        predictionId,
        lot.id,
        JSON.stringify({ material: lot.material, form: lot.form, grade: lot.grade, condition: lot.condition, weight_kg: Number(lot.estimated_weight_kg) }),
        ctx.org.id,
      ]);
    }
    return withOk(`/app/vendre/lots/${lot.id}`, publish ? "Lot publié ! Les acheteurs proches sont prévenus." : "Brouillon enregistré.");
  });
}

async function ownLot(lotId: string, orgId: string) {
  const db = await getDb();
  const lot = await db.one<{ id: string; status: string; seller_org_id: string; material: string; form: string | null; estimated_weight_kg: string }>(
    "select id, status, seller_org_id, material, form, estimated_weight_kg from lots where id = $1 and seller_org_id = $2",
    [lotId, orgId],
  );
  if (!lot) throw new BusinessError("Lot introuvable.");
  return lot;
}

export async function updateLotAction(fd: FormData) {
  const ctx = await requireOrg();
  const id = str(fd, "id");
  await runAction(`/app/vendre/lots/${id}`, async () => {
    const lot = await ownLot(id, ctx.org.id);
    if (!["brouillon", "publie", "expire"].includes(lot.status)) throw new BusinessError("Ce lot ne peut plus être modifié (vente en cours).");
    const input = LotInputSchema.partial().parse({
      title: str(fd, "title") || undefined,
      estimated_weight_kg: str(fd, "estimated_weight_kg") || undefined,
      price_per_t_eur: str(fd, "price_per_t_eur") || undefined,
      description: str(fd, "description") || null,
      dimensions: str(fd, "dimensions") || null,
      packaging: str(fd, "packaging") || null,
      legal_qualification: str(fd, "legal_qualification") || undefined,
      condition: str(fd, "condition") || undefined,
    });
    const weight = input.estimated_weight_kg ?? Number(lot.estimated_weight_kg);
    const sugg = await suggestPrice({ material: lot.material, form: lot.form, weightKg: weight, pricePerTonneCents: input.price_per_t_eur != null ? Math.round(input.price_per_t_eur * 100) : null, sellerOrgId: ctx.org.id });
    const price = sugg.pricePerTonneCents ?? 0;
    const db = await getDb();
    await db.query(
      `update lots set title = coalesce($2, title), estimated_weight_kg = $3, price_per_t_cents = $4, total_price_cents = $5,
       description = $6, dimensions = $7, packaging = $8, legal_qualification = coalesce($9, legal_qualification), condition = coalesce($10, condition), updated_at = now()
       where id = $1`,
      [id, input.title ?? null, weight, price, lotTotalCents(weight, price), input.description ?? null, input.dimensions ?? null, input.packaging ?? null, input.legal_qualification ?? null, input.condition ?? null],
    );
    await audit("lot.update", { userId: ctx.user.id, orgId: ctx.org.id, targetType: "lot", targetId: id });
    revalidatePath(`/app/vendre/lots/${id}`);
    return withOk(`/app/vendre/lots/${id}`, sugg.warning ? `Modifications enregistrées. ${sugg.warning}` : "Modifications enregistrées.");
  });
}

export async function lotStatusAction(fd: FormData) {
  const ctx = await requireOrg();
  const id = str(fd, "id");
  const to = str(fd, "to");
  await runAction(`/app/vendre/lots/${id}`, async () => {
    const lot = await ownLot(id, ctx.org.id);
    if (to === "publie") await publishLot(lot.id);
    else if (to === "annule" || to === "brouillon") await setLotStatus(lot.id, to);
    else throw new BusinessError("Action non autorisée.");
    await audit(`lot.${to}`, { userId: ctx.user.id, orgId: ctx.org.id, targetType: "lot", targetId: id });
    return withOk(`/app/vendre/lots/${id}`, to === "publie" ? "Lot publié." : to === "annule" ? "Lot retiré." : "Lot repassé en brouillon.");
  });
}
