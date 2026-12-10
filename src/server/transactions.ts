import "server-only";
import { isPurchasable } from "@/lib/republish";
import { getDb, type Queryable } from "./db";
import { humanRef } from "./crypto";
import { getNumber } from "./settings";
import { getEntitlements } from "./entitlements";
import { getCarrierProvider } from "./carriers";
import { generateTransactionDocuments, regenerateCessionWithActualWeight } from "./documents";
import { audit, notify } from "./notify";
import { emitWebhook } from "./webhooks-out";
import { declareTransaction } from "./trackdechets";
import { UserError } from "@/lib/errors";
import { appUrl, getStripe } from "./stripe";
import { log } from "./log";
import { specSnapshot } from "./specs";
import { computeFees } from "@/lib/pricing";
import { addBusinessDays, assertLotTransition, assertTxTransition, canReleasePayment, type LotStatus, type TxStatus } from "@/lib/lot-status";
import { haversineKm } from "@/lib/geo";
import { eur } from "@/lib/format";

export interface TxRow {
  id: string;
  reference: string;
  lot_id: string;
  seller_org_id: string;
  buyer_org_id: string;
  lot_price_cents: string;
  buyer_fee_cents: string;
  seller_commission_cents: string;
  seller_net_cents: string;
  platform_revenue_cents: string;
  payment_fee_cents: string;
  delivery_cost_cents: string;
  buyer_total_cents: string;
  seller_plan: string;
  logistics: "enlevement" | "livraison";
  pickup_slot: string | null;
  status: TxStatus;
  payment_mode: "stripe" | "simule";
  stripe_payment_intent_id: string | null;
  stripe_checkout_session_id: string | null;
  stripe_transfer_id: string | null;
  actual_weight_kg: string | null;
  distance_km: string | null;
  paid_at: string | null;
  received_at: string | null;
  released_at: string | null;
  auto_release_at: string | null;
  refunded_cents: string;
  created_at: string;
}

export class BusinessError extends UserError {}

async function moveLot(q: Queryable, lotId: string, to: LotStatus) {
  const lot = await q.one<{ status: LotStatus }>("select status from lots where id = $1", [lotId]);
  if (!lot) throw new BusinessError("Lot introuvable");
  if (lot.status === to) return;
  assertLotTransition(lot.status, to);
  await q.query("update lots set status = $2, updated_at = now() where id = $1", [lotId, to]);
}

async function moveTx(q: Queryable, txId: string, to: TxStatus, extra = "", params: unknown[] = []) {
  const tx = await q.one<{ status: TxStatus }>("select status from transactions where id = $1 for update", [txId]);
  if (!tx) throw new BusinessError("Transaction introuvable");
  assertTxTransition(tx.status, to);
  return (await q.one<TxRow>(`update transactions set status = $2, updated_at = now() ${extra} where id = $1 returning *`, [txId, to, ...params]))!;
}

/** Devis de livraison pour un lot (transporteur partenaire, au prix coûtant). */
export async function deliveryQuote(lotId: string, buyerOrgId: string) {
  const db = await getDb();
  const r = await db.one<{ lat: number; lng: number; blat: number; blng: number; kg: string; region_id: string | null }>(
    `select l.lat, l.lng, b.lat as blat, b.lng as blng, l.estimated_weight_kg as kg, s.region_id
     from lots l join organizations s on s.id = l.seller_org_id, organizations b where l.id = $1 and b.id = $2`,
    [lotId, buyerOrgId],
  );
  if (!r || r.blat == null) return null;
  const d = haversineKm(r.lat, r.lng, r.blat, r.blng);
  return { distanceKm: d, ...(await getCarrierProvider(db).quote({ distanceKm: d, weightKg: Number(r.kg), regionId: r.region_id })) };
}

/**
 * Démarre un achat : réserve le lot, fige le calcul des frais, crée la transaction.
 * Retourne l'URL de paiement (Stripe Checkout, ou page de paiement simulé).
 */
export async function startPurchase(input: { lotId: string; buyerOrgId: string; userId: string; logistics: "enlevement" | "livraison"; pickupSlot?: string | null }) {
  const db = await getDb();
  const quote = input.logistics === "livraison" ? await deliveryQuote(input.lotId, input.buyerOrgId) : null;
  if (input.logistics === "livraison" && !quote) throw new BusinessError("Adresse de livraison inconnue : complétez l'adresse de votre organisation.");
  const stripe = await getStripe();

  const tx = await db.tx(async (q) => {
    const lot = await q.one<{ id: string; status: LotStatus; seller_org_id: string; total_price_cents: string; lat: number; lng: number; title: string; available_from: string | null }>(
      "select id, status, seller_org_id, total_price_cents, lat, lng, title, available_from from lots where id = $1 for update",
      [input.lotId],
    );
    if (!lot) throw new BusinessError("Lot introuvable");
    if (lot.seller_org_id === input.buyerOrgId) throw new BusinessError("Vous ne pouvez pas acheter votre propre lot.");
    if (lot.status !== "publie") throw new BusinessError("Ce lot n'est plus disponible.");
    // Dépôt prévisionnel (chantier M) : aucun paiement sur un stock pas encore disponible.
    if (!isPurchasable(lot)) throw new BusinessError(`Ce lot sera disponible à partir du ${new Date(lot.available_from!).toLocaleDateString("fr-FR")} : il ne peut pas encore être acheté.`);
    const buyer = await q.one<{ can_buy: boolean; status: string; lat: number | null; lng: number | null }>(
      "select can_buy, status, lat, lng from organizations where id = $1",
      [input.buyerOrgId],
    );
    if (!buyer?.can_buy || buyer.status !== "active") throw new BusinessError("Votre organisation n'est pas habilitée à acheter.");
    // Conditions figées à la commande : droits ACTUELS du vendeur (relus en base), puis snapshot dans la transaction.
    const ent = await getEntitlements(lot.seller_org_id, q);
    const plan = ent.plan;
    const fees = computeFees(Number(lot.total_price_cents), ent, quote?.costCents ?? 0);
    const distance = buyer.lat != null && buyer.lng != null ? haversineKm(lot.lat, lot.lng, buyer.lat, buyer.lng) : null;
    const row = await q.one<TxRow>(
      `insert into transactions(reference, lot_id, seller_org_id, buyer_org_id, lot_price_cents, buyer_fee_cents, seller_commission_cents,
        seller_net_cents, platform_revenue_cents, payment_fee_cents, delivery_cost_cents, buyer_total_cents, seller_plan, logistics,
        pickup_slot, payment_mode, distance_km, commission_rate_bps, buyer_fee_bps, plan_at_purchase, entitlements_snapshot)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$13,$20) returning *`,
      [
        humanRef("TX"),
        lot.id,
        lot.seller_org_id,
        input.buyerOrgId,
        fees.lotPriceCents,
        fees.buyerFeeCents,
        fees.sellerCommissionCents,
        fees.sellerNetCents,
        fees.platformRevenueCents,
        fees.paymentFeeCents,
        fees.deliveryCostCents,
        fees.buyerTotalCents,
        plan,
        input.logistics,
        input.pickupSlot || null,
        stripe ? "stripe" : "simule",
        distance,
        Math.round(ent.sellerCommissionRate * 10000),
        Math.round(ent.buyerFeeRate * 10000),
        JSON.stringify(ent),
      ],
    );
    // Fiche technique figée à la commande (pièce contractuelle en cas de litige de conformité).
    const snap = await specSnapshot(lot.id, q);
    if (snap) await q.query("update transactions set spec_snapshot = $2, spec_version = $3 where id = $1", [row!.id, JSON.stringify(snap), snap.version]);
    await moveLot(q, lot.id, "reserve");
    if (quote) {
      await q.query("insert into shipments(transaction_id, carrier_id, carrier_name, cost_cents, status) values ($1,$2,$3,$4,'devis')", [
        row!.id,
        quote.carrierId,
        quote.carrierName,
        quote.costCents,
      ]);
    }
    await audit("transaction.start", { userId: input.userId, orgId: input.buyerOrgId, targetType: "transaction", targetId: row!.id, q });
    return { ...row!, lotTitle: lot.title };
  });

  if (!stripe) return { tx, url: `/app/acheter/paiement/${tx.id}` };
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    locale: "fr",
    line_items: [
      { quantity: 1, price_data: { currency: "eur", unit_amount: Number(tx.lot_price_cents), product_data: { name: `Lot ${tx.lotTitle}` } } },
      { quantity: 1, price_data: { currency: "eur", unit_amount: Number(tx.buyer_fee_cents), product_data: { name: "Frais de service La Bonne Chute" } } },
      ...(Number(tx.delivery_cost_cents) > 0
        ? [{ quantity: 1, price_data: { currency: "eur", unit_amount: Number(tx.delivery_cost_cents), product_data: { name: "Livraison (prix transporteur)" } } }]
        : []),
    ],
    // Paiement séparé du virement : les fonds restent chez Stripe jusqu'à la libération (transfer).
    payment_intent_data: { transfer_group: tx.reference, metadata: { transaction_id: tx.id } },
    metadata: { kind: "lot_purchase", transaction_id: tx.id },
    success_url: `${appUrl()}/achats/${tx.id}?paiement=ok`,
    cancel_url: `${appUrl()}/achats/${tx.id}?paiement=annule`,
    expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
  });
  await db.query("update transactions set stripe_checkout_session_id = $2 where id = $1", [tx.id, session.id]);
  return { tx, url: session.url! };
}

/**
 * Paiement confirmé (webhook Stripe ou simulation). Idempotent : un second appel ne repasse pas le lot en « payé ».
 */
export async function markPaid(txId: string, opts: { paymentIntentId?: string | null } = {}) {
  const db = await getDb();
  const result = await db.tx(async (q) => {
    const cur = await q.one<TxRow>("select * from transactions where id = $1 for update", [txId]);
    if (!cur) throw new BusinessError("Transaction introuvable");
    if (cur.status !== "en_attente_paiement") return { tx: cur, alreadyPaid: true };
    const days = await getNumber("auto_release_business_days", q);
    const tx = await moveTx(q, txId, "paye", ", paid_at = now(), auto_release_at = $3, stripe_payment_intent_id = coalesce($4, stripe_payment_intent_id)", [
      addBusinessDays(new Date(), days),
      opts.paymentIntentId ?? null,
    ]);
    await moveLot(q, tx.lot_id, "paye");
    if (tx.logistics === "enlevement") {
      await moveTx(q, txId, "a_retirer");
      await moveLot(q, tx.lot_id, "a_retirer");
    } else {
      const ship = await q.one<{ id: string; cost_cents: string; carrier_name: string }>("select id, cost_cents, carrier_name from shipments where transaction_id = $1", [txId]);
      if (ship) {
        const booking = await getCarrierProvider(q).book({ quote: { carrierId: null, carrierName: ship.carrier_name, costCents: Number(ship.cost_cents) }, transactionId: txId, pickupAddress: null, deliveryAddress: null });
        await q.query("update shipments set status = 'reserve', tracking_ref = $2, updated_at = now() where id = $1", [ship.id, booking.trackingRef]);
      }
    }
    await generateTransactionDocuments(txId, q);
    await notify(tx.seller_org_id, { kind: "lot.sold", title: "Votre lot est vendu et payé", body: `Paiement sécurisé reçu (${eur(tx.lot_price_cents)}). Les fonds seront libérés à la confirmation de réception. Les documents sont prêts.`, link: `/app/vendre/ventes/${tx.id}`, email: true }, q);
    await notify(tx.buyer_org_id, { kind: "tx.paid", title: "Paiement confirmé", body: "Les coordonnées complètes du vendeur sont maintenant visibles. Organisez l'enlèvement ou suivez la livraison.", link: `/app/acheter/achats/${tx.id}`, email: true }, q);
    await audit("transaction.paid", { orgId: tx.buyer_org_id, targetType: "transaction", targetId: tx.id, details: { mode: tx.payment_mode }, q });
    return { tx: (await q.one<TxRow>("select * from transactions where id = $1", [txId]))!, alreadyPaid: false };
  });
  if (!result.alreadyPaid) {
    const t = result.tx;
    await emitWebhook(t.seller_org_id, "lot.sold", { transaction_id: t.id, reference: t.reference, lot_id: t.lot_id, lot_price_cents: Number(t.lot_price_cents), seller_net_cents: Number(t.seller_net_cents) }).catch((e) =>
      log.warn("webhook.emit_failed", { error: String(e) }),
    );
    await declareTransaction(t.id).catch((e) => log.warn("trackdechets.failed", { error: String(e) }));
  }
  return result;
}

/** L'acheteur confirme la réception avec la pesée (la pesée fait foi), puis libération des fonds. */
export async function confirmReception(txId: string, buyerOrgId: string, actualWeightKg: number, userId?: string) {
  if (!(actualWeightKg > 0)) throw new BusinessError("Le poids réel (pesée) est obligatoire.");
  const db = await getDb();
  await db.tx(async (q) => {
    const cur = await q.one<TxRow>("select * from transactions where id = $1 for update", [txId]);
    if (!cur || cur.buyer_org_id !== buyerOrgId) throw new BusinessError("Transaction introuvable");
    await moveTx(q, txId, "receptionne", ", received_at = now(), actual_weight_kg = $3", [actualWeightKg]);
    await q.query("update lots set actual_weight_kg = $2 where id = $1", [cur.lot_id, actualWeightKg]);
    await moveLot(q, cur.lot_id, "receptionne");
    await regenerateCessionWithActualWeight(txId, q);
    await audit("transaction.received", { userId, orgId: buyerOrgId, targetType: "transaction", targetId: txId, details: { actualWeightKg }, q });
  });
  return releasePayment(txId);
}

/** Libère les fonds au vendeur si la règle le permet (réception + pesée, ou délai sans litige). */
export async function releasePayment(txId: string, opts: { force?: boolean; byAdmin?: string } = {}) {
  const db = await getDb();
  const tx = await db.one<TxRow & { stripe_account_id: string | null; stripe_onboarded: boolean }>(
    "select t.*, o.stripe_account_id, o.stripe_onboarded from transactions t join organizations o on o.id = t.seller_org_id where t.id = $1",
    [txId],
  );
  if (!tx) throw new BusinessError("Transaction introuvable");
  const openDispute = await db.one("select 1 from disputes where transaction_id = $1 and status in ('ouvert','en_arbitrage')", [txId]);
  if (!opts.force) {
    const check = canReleasePayment({
      status: tx.status,
      receivedAt: tx.received_at ? new Date(tx.received_at) : null,
      autoReleaseAt: tx.auto_release_at ? new Date(tx.auto_release_at) : null,
      hasOpenDispute: Boolean(openDispute),
      actualWeightKg: tx.actual_weight_kg == null ? null : Number(tx.actual_weight_kg),
    });
    if (!check.ok) return { released: false, reason: check.reason };
  }
  let transferId: string | null = null;
  if (tx.payment_mode === "stripe") {
    const stripe = await getStripe();
    if (!stripe || !tx.stripe_account_id || !tx.stripe_onboarded) {
      return { released: false, reason: "Le vendeur doit finaliser son compte de paiement Stripe pour recevoir les fonds." };
    }
    const transfer = await stripe.transfers.create({
      amount: Number(tx.seller_net_cents),
      currency: "eur",
      destination: tx.stripe_account_id,
      transfer_group: tx.reference,
      metadata: { transaction_id: tx.id },
    }, { idempotencyKey: `release-${tx.id}` });
    transferId = transfer.id;
  }
  await db.tx(async (q) => {
    const cur = await q.one<TxRow>("select * from transactions where id = $1 for update", [txId]);
    if (!cur || cur.status === "libere") return;
    if (cur.status !== "receptionne" && cur.status !== "litige") {
      // Libération automatique : on passe par « réceptionné » pour garder une machine d'états cohérente.
      await moveTx(q, txId, "receptionne", ", received_at = coalesce(received_at, now())");
      await moveLot(q, cur.lot_id, "receptionne");
    }
    await moveTx(q, txId, "libere", ", released_at = now(), stripe_transfer_id = $3", [transferId]);
    await moveLot(q, cur.lot_id, "cloture");
    await notify(cur.seller_org_id, { kind: "payment.released", title: "Paiement libéré", body: `${eur(cur.seller_net_cents)} ${cur.payment_mode === "stripe" ? "virés sur votre compte" : "(paiement simulé)"}. Votre certificat d'impact est mis à jour.`, link: `/app/vendre/ventes/${cur.id}`, email: true }, q);
    await notify(cur.buyer_org_id, { kind: "tx.closed", title: "Transaction terminée", body: "Merci ! Pensez à noter le vendeur.", link: `/app/acheter/achats/${cur.id}` }, q);
    await audit("transaction.released", { userId: opts.byAdmin ?? null, orgId: cur.seller_org_id, targetType: "transaction", targetId: cur.id, details: { auto: !cur.received_at, force: Boolean(opts.force) }, q });
  });
  await emitWebhook(tx.seller_org_id, "payment.released", { transaction_id: tx.id, reference: tx.reference, amount_cents: Number(tx.seller_net_cents) }).catch(() => undefined);
  return { released: true };
}

/** Annule une transaction non payée (ex. Checkout expiré) et remet le lot en ligne. */
export async function cancelPendingTransaction(txId: string) {
  const db = await getDb();
  await db.tx(async (q) => {
    const cur = await q.one<TxRow>("select * from transactions where id = $1 for update", [txId]);
    if (!cur || cur.status !== "en_attente_paiement") return;
    await moveTx(q, txId, "annule");
    await moveLot(q, cur.lot_id, "publie");
  });
}

export async function openDispute(input: { txId: string; orgId: string; userId: string; reason: string; photos: string[]; kind?: "general" | "conformite"; nonconformKeys?: string[] }) {
  const db = await getDb();
  return db.tx(async (q) => {
    const cur = await q.one<TxRow>("select * from transactions where id = $1 for update", [input.txId]);
    if (!cur || (cur.buyer_org_id !== input.orgId && cur.seller_org_id !== input.orgId)) throw new BusinessError("Transaction introuvable");
    await moveTx(q, input.txId, "litige");
    await moveLot(q, cur.lot_id, "litige");
    const d = await q.one<{ id: string }>("insert into disputes(transaction_id, opened_by_org_id, reason, photos, kind, nonconform_keys) values ($1,$2,$3,$4,$5,$6) returning id", [
      input.txId,
      input.orgId,
      input.reason,
      input.photos,
      input.kind ?? "general",
      input.nonconformKeys ?? [],
    ]);
    const other = cur.buyer_org_id === input.orgId ? cur.seller_org_id : cur.buyer_org_id;
    await notify(other, { kind: "dispute.opened", title: "Un litige a été ouvert", body: `Motif : ${input.reason}. Le paiement reste bloqué ; l'équipe La Bonne Chute va arbitrer.`, link: cur.buyer_org_id === input.orgId ? `/app/vendre/ventes/${cur.id}` : `/app/acheter/achats/${cur.id}`, email: true }, q);
    await audit("dispute.open", { userId: input.userId, orgId: input.orgId, targetType: "dispute", targetId: d!.id, q });
    return d!.id;
  });
}

/** Arbitrage admin : remboursement total, partiel, ou libération au vendeur. */
export async function resolveDispute(input: { disputeId: string; adminUserId: string; outcome: "remboursement" | "partiel" | "liberation"; refundCents?: number; note: string }) {
  const db = await getDb();
  const d = await db.one<{ id: string; transaction_id: string; status: string }>("select id, transaction_id, status from disputes where id = $1", [input.disputeId]);
  if (!d || !["ouvert", "en_arbitrage"].includes(d.status)) throw new BusinessError("Litige introuvable ou déjà résolu");
  const tx = (await db.one<TxRow>("select * from transactions where id = $1", [d.transaction_id]))!;
  if (input.outcome === "liberation") {
    await db.query("update disputes set status = 'resolu_liberation', resolution_note = $2, resolved_at = now(), updated_at = now() where id = $1", [d.id, input.note]);
    await audit("dispute.resolve", { userId: input.adminUserId, targetType: "dispute", targetId: d.id, details: { outcome: "liberation" } });
    return releasePayment(tx.id, { force: true, byAdmin: input.adminUserId });
  }
  const refund = input.outcome === "remboursement" ? Number(tx.buyer_total_cents) : Math.min(Number(tx.buyer_total_cents), Math.max(0, Math.round(input.refundCents ?? 0)));
  if (refund <= 0) throw new BusinessError("Montant de remboursement invalide");
  if (tx.payment_mode === "stripe" && tx.stripe_payment_intent_id) {
    const stripe = await getStripe();
    await stripe?.refunds.create({ payment_intent: tx.stripe_payment_intent_id, amount: refund }, { idempotencyKey: `refund-${d.id}` });
  }
  await db.tx(async (q) => {
    if (input.outcome === "remboursement") {
      await moveTx(q, tx.id, "rembourse", ", refunded_cents = $3", [refund]);
      await moveLot(q, tx.lot_id, "publie");
      await q.query("update disputes set status = 'resolu_remboursement', refund_cents = $2, resolution_note = $3, resolved_at = now(), updated_at = now() where id = $1", [d.id, refund, input.note]);
    } else {
      // Remboursement partiel : le reste est libéré au vendeur, au prorata.
      const ratio = 1 - refund / Number(tx.buyer_total_cents);
      await moveTx(q, tx.id, "rembourse_partiel", ", refunded_cents = $3, seller_net_cents = $4, released_at = now()", [refund, Math.round(Number(tx.seller_net_cents) * ratio)]);
      await moveLot(q, tx.lot_id, "cloture");
      await q.query("update disputes set status = 'resolu_partiel', refund_cents = $2, resolution_note = $3, resolved_at = now(), updated_at = now() where id = $1", [d.id, refund, input.note]);
    }
    for (const org of [tx.buyer_org_id, tx.seller_org_id])
      await notify(org, { kind: "dispute.resolved", title: "Litige arbitré", body: `${input.note} — Remboursement : ${eur(refund)}.`, link: org === tx.buyer_org_id ? `/app/acheter/achats/${tx.id}` : `/app/vendre/ventes/${tx.id}`, email: true }, q);
    await audit("dispute.resolve", { userId: input.adminUserId, targetType: "dispute", targetId: d.id, details: { outcome: input.outcome, refund }, q });
  });
  if (input.outcome === "partiel" && tx.payment_mode === "stripe") {
    const fresh = (await db.one<TxRow & { stripe_account_id: string | null }>("select t.*, o.stripe_account_id from transactions t join organizations o on o.id = t.seller_org_id where t.id = $1", [tx.id]))!;
    const stripe = await getStripe();
    if (stripe && fresh.stripe_account_id)
      await stripe.transfers.create({ amount: Number(fresh.seller_net_cents), currency: "eur", destination: fresh.stripe_account_id, transfer_group: fresh.reference }, { idempotencyKey: `partial-${d.id}` });
  }
  return { released: input.outcome === "partiel" };
}
