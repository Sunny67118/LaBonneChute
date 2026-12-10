"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/server/db";
import { requireOrg } from "@/server/auth";
import { runAction, str, withOk } from "@/server/action-utils";
import { BusinessError, confirmReception, markPaid, openDispute, startPurchase } from "@/server/transactions";
import { getStripe } from "@/server/stripe";
import { MAX_UPLOAD_BYTES, putFile, sniffMime } from "@/server/storage";
import { audit } from "@/server/notify";

export async function buyAction(fd: FormData) {
  const ctx = await requireOrg();
  const lotId = str(fd, "lot_id");
  await runAction(`/catalogue/${lotId}`, async () => {
    if (!ctx.org.can_buy) throw new BusinessError("Activez le profil acheteur dans les paramètres.");
    const logistics = str(fd, "logistics") === "livraison" ? "livraison" : "enlevement";
    const slot = str(fd, "pickup_slot");
    if (logistics === "enlevement" && !slot) throw new BusinessError("Proposez un créneau d'enlèvement.");
    const { url } = await startPurchase({ lotId, buyerOrgId: ctx.org.id, userId: ctx.user.id, logistics, pickupSlot: slot ? new Date(slot).toISOString() : null });
    return url;
  });
}

/** Paiement SIMULÉ (aucune clé Stripe) : même machine d'états que le vrai paiement. */
export async function simulatePaymentAction(fd: FormData) {
  const ctx = await requireOrg();
  const txId = str(fd, "tx_id");
  await runAction(`/app/acheter/paiement/${txId}`, async () => {
    if (await getStripe()) throw new BusinessError("Le paiement simulé est désactivé lorsque Stripe est configuré.");
    const db = await getDb();
    const tx = await db.one<{ buyer_org_id: string }>("select buyer_org_id from transactions where id = $1", [txId]);
    if (!tx || tx.buyer_org_id !== ctx.org.id) throw new BusinessError("Transaction introuvable.");
    await markPaid(txId);
    return withOk(`/app/acheter/achats/${txId}`, "Paiement simulé confirmé. Les documents sont générés.");
  });
}

export async function confirmReceptionAction(fd: FormData) {
  const ctx = await requireOrg();
  const txId = str(fd, "tx_id");
  await runAction(`/app/acheter/achats/${txId}`, async () => {
    const kg = Number(str(fd, "actual_weight_kg").replace(",", "."));
    const r = await confirmReception(txId, ctx.org.id, kg, ctx.user.id);
    revalidatePath(`/app/acheter/achats/${txId}`);
    return withOk(`/app/acheter/achats/${txId}`, r.released ? "Réception confirmée, paiement libéré au vendeur. Merci !" : `Réception confirmée. ${r.reason ?? ""}`);
  });
}

export async function markDeliveredAction(fd: FormData) {
  const ctx = await requireOrg();
  const txId = str(fd, "tx_id");
  await runAction(`/app/vendre/ventes/${txId}`, async () => {
    const db = await getDb();
    const tx = await db.one<{ seller_org_id: string; status: string; lot_id: string; logistics: string }>("select seller_org_id, status, lot_id, logistics from transactions where id = $1", [txId]);
    if (!tx || tx.seller_org_id !== ctx.org.id) throw new BusinessError("Transaction introuvable.");
    if (tx.status !== "paye" || tx.logistics !== "livraison") throw new BusinessError("Action non disponible.");
    await db.query("update transactions set status = 'livre', updated_at = now() where id = $1", [txId]);
    await db.query("update lots set status = 'livre', updated_at = now() where id = $1 and status = 'paye'", [tx.lot_id]);
    await db.query("update shipments set status = 'livre', updated_at = now() where transaction_id = $1", [txId]);
    await audit("transaction.delivered", { userId: ctx.user.id, orgId: ctx.org.id, targetType: "transaction", targetId: txId });
    return withOk(`/app/vendre/ventes/${txId}`, "Livraison signalée. L'acheteur doit confirmer la réception.");
  });
}

export async function openDisputeAction(fd: FormData) {
  const ctx = await requireOrg();
  const txId = str(fd, "tx_id");
  const back = str(fd, "back") || `/app/acheter/achats/${txId}`;
  await runAction(back, async () => {
    const reason = str(fd, "reason");
    if (reason.length < 10) throw new BusinessError("Décrivez le problème (10 caractères minimum).");
    const photos: string[] = [];
    for (const f of fd.getAll("photos")) {
      if (!(f instanceof File) || f.size === 0) continue;
      if (f.size > MAX_UPLOAD_BYTES) throw new BusinessError("Photo trop lourde (8 Mo max).");
      const buf = Buffer.from(await f.arrayBuffer());
      const mime = sniffMime(buf);
      if (!mime?.startsWith("image/")) throw new BusinessError("Seules les photos sont acceptées.");
      photos.push(await putFile(`disputes/${txId}`, buf, mime.split("/")[1], mime));
    }
    const kind = str(fd, "kind") === "conformite" ? "conformite" : "general";
    const nonconform = fd.getAll("nonconform").filter((x): x is string => typeof x === "string" && /^[a-z0-9_]{1,40}$/.test(x)).slice(0, 30);
    await openDispute({ txId, orgId: ctx.org.id, userId: ctx.user.id, reason, photos, kind, nonconformKeys: nonconform });
    return withOk(back, "Litige ouvert. Le paiement reste bloqué ; l'équipe vous contacte.");
  });
}

export async function rateAction(fd: FormData) {
  const ctx = await requireOrg();
  const txId = str(fd, "tx_id");
  const back = str(fd, "back");
  await runAction(back, async () => {
    const score = Number(str(fd, "score"));
    if (!(score >= 1 && score <= 5)) throw new BusinessError("Note entre 1 et 5.");
    const db = await getDb();
    const tx = await db.one<{ buyer_org_id: string; seller_org_id: string; status: string }>("select buyer_org_id, seller_org_id, status from transactions where id = $1", [txId]);
    if (!tx || ![tx.buyer_org_id, tx.seller_org_id].includes(ctx.org.id)) throw new BusinessError("Transaction introuvable.");
    if (!["libere", "rembourse_partiel", "receptionne"].includes(tx.status)) throw new BusinessError("Vous pourrez noter après la réception.");
    const rated = tx.buyer_org_id === ctx.org.id ? tx.seller_org_id : tx.buyer_org_id;
    await db.query("insert into ratings(transaction_id, rater_org_id, rated_org_id, score, comment) values ($1,$2,$3,$4,$5) on conflict (transaction_id, rater_org_id) do update set score = $4, comment = $5", [
      txId, ctx.org.id, rated, score, str(fd, "comment").slice(0, 500) || null,
    ]);
    return withOk(back, "Merci pour votre avis !");
  });
}
