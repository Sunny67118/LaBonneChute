import { beforeAll, describe, expect, it } from "vitest";
import { testPhotos } from "./photo-helper";
import { getDb, migrate, type Db } from "@/server/db";
import { seed } from "@/server/seed";
import { createLot } from "@/server/lots";
import { startPurchase } from "@/server/transactions";
import { changePlan } from "@/server/billing";
import { loadOrg } from "@/server/auth";
import { suggestPrice } from "@/server/pricing-service";
import Stripe from "stripe";
import { NextRequest } from "next/server";
import { getEntitlements } from "@/server/entitlements";
import { applyDueSubscriptionChanges, cancelPendingDowngrade, markSubscriptionPastDue } from "@/server/billing";
import { computeFees } from "@/lib/pricing";

let db: Db;
async function makeOrg(name: string, opts: { sell?: boolean; buy?: boolean } = {}) {
  const r = await db.one<{ id: string }>(
    `insert into organizations(name, lat, lng, can_sell, can_buy, plan, subscription_status, address, city)
     values ($1,48.58,7.75,$2,$3,'essentiel','none','1 rue Test','Testville') returning id`,
    [name, opts.sell ?? false, opts.buy ?? false],
  );
  return r!.id;
}

beforeAll(async () => {
  db = await getDb();
  await migrate(db);
  await seed(db);
});

describe("Bug C0 — changement de formule Essentiel → Volume (paiement simulé)", () => {
  it("la commission vendeur passe à 0 % sur la transaction suivante, le frais acheteur reste à 6 %", async () => {
    const seller = await makeOrg("C0 vendeur", { sell: true });
    const buyer = await makeOrg("C0 acheteur", { buy: true });
    const user = (await db.one<{ id: string }>("select id from users limit 1"))!.id;
    // Lot publié AVANT le changement de formule (2 t × 500 €/t = 1 000 €)
    const lot = await createLot(seller, { material: "acier", estimated_weight_kg: 2000, price_per_t_eur: 500, publish: true }, { source: "manuel", seedPhotos: await testPhotos(db) }, db);
    const before = await suggestPrice({ material: "acier", weightKg: 2000, pricePerTonneCents: 50000, sellerOrgId: seller });
    expect(before.comparison?.netCents.min).toBe(94_000);

    await changePlan((await loadOrg(seller))!, "volume", user);
    const after = await suggestPrice({ material: "acier", weightKg: 2000, pricePerTonneCents: 50000, sellerOrgId: seller });
    expect(after.sellerCommissionRate).toBe(0);
    expect(after.comparison?.netCents.min).toBe(100_000);

    const { tx } = await startPurchase({ lotId: lot.id, buyerOrgId: buyer, userId: user, logistics: "enlevement" });
    expect(Number(tx.seller_commission_cents)).toBe(0);
    expect(Number(tx.seller_net_cents)).toBe(100_000);
    expect(Number(tx.buyer_fee_cents)).toBe(6_000);
    expect(Number(tx.buyer_total_cents)).toBe(106_000);
  });
});


async function seller(name: string, plan = "essentiel", status = "none", extra = "") {
  const r = await db.one<{ id: string }>(
    `insert into organizations(name, lat, lng, can_sell, can_buy, plan, subscription_status, address, city)
     values ($1,48.58,7.75,true,false,$2,$3,'1 rue Test','Testville') returning id`,
    [name, plan, status],
  );
  if (extra) await db.query(`update organizations set ${extra} where id = $1`, [r!.id]);
  return r!.id;
}

describe("Matrice des formules (C5)", () => {
  it("modes d'ajout, commission, RSE et API par formule", async () => {
    const ess = await getEntitlements(await seller("M ess"));
    const vol = await getEntitlements(await seller("M vol", "volume", "active"));
    const con = await getEntitlements(await seller("M con", "connecte", "active"));
    const rse = await getEntitlements(await seller("M rse", "essentiel", "none", "rse_option = true"));
    expect([ess.canPhoto, ess.canExcelImport, ess.canApiErp, ess.canUseWebhooks, ess.rseLevel, ess.sellerCommissionRate]).toEqual([true, false, false, false, "simple", 0.06]);
    expect([vol.canPhoto, vol.canExcelImport, vol.canApiErp, vol.canUseWebhooks, vol.rseLevel, vol.sellerCommissionRate]).toEqual([true, true, false, false, "complet", 0]);
    expect([con.canPhoto, con.canExcelImport, con.canApiErp, con.canUseWebhooks, con.rseLevel, con.sellerCommissionRate]).toEqual([true, true, true, true, "complet", 0]);
    expect([rse.canExcelImport, rse.rseLevel, rse.sellerCommissionRate]).toEqual([false, "complet", 0.06]);
    for (const e of [ess, vol, con, rse]) expect(e.buyerFeeRate).toBe(0.06);
  });

  it("montants de référence : 1 000 € → acheteur 1 060 €, vendeur Essentiel 940 €, abonné 1 000 €", async () => {
    const ess = computeFees(100_000, await getEntitlements(await seller("F ess")));
    const vol = computeFees(100_000, await getEntitlements(await seller("F vol", "volume", "active")));
    expect([ess.buyerTotalCents, ess.sellerNetCents, vol.buyerTotalCents, vol.sellerNetCents]).toEqual([106_000, 94_000, 106_000, 100_000]);
  });
});

describe("Règles de bascule (C2)", () => {
  const user = async () => (await db.one<{ id: string }>("select id from users limit 1"))!.id;
  const buyer = async (n: string) => (await db.one<{ id: string }>(
    "insert into organizations(name, lat, lng, can_sell, can_buy, address, city) values ($1,48.6,7.75,false,true,'2 rue Test','Testville') returning id", [n]))!.id;

  it("une transaction créée AVANT un changement conserve ses taux (snapshot)", async () => {
    const s = await seller("Snap vendeur");
    const lot = await createLot(s, { material: "acier", estimated_weight_kg: 2000, price_per_t_eur: 500, publish: true }, { source: "manuel", seedPhotos: await testPhotos(db) }, db);
    const { tx } = await startPurchase({ lotId: lot.id, buyerOrgId: await buyer("Snap acheteur"), userId: await user(), logistics: "enlevement" });
    await changePlan((await loadOrg(s))!, "volume", await user());
    const after = await db.one<{ seller_commission_cents: string; commission_rate_bps: number; buyer_fee_bps: number; plan_at_purchase: string; entitlements_snapshot: { plan: string } }>(
      "select seller_commission_cents, commission_rate_bps, buyer_fee_bps, plan_at_purchase, entitlements_snapshot from transactions where id = $1", [tx.id]);
    expect(Number(after!.seller_commission_cents)).toBe(6_000);
    expect([after!.commission_rate_bps, after!.buyer_fee_bps, after!.plan_at_purchase, after!.entitlements_snapshot.plan]).toEqual([600, 600, "essentiel", "essentiel"]);
  });

  it("descente programmée : droits conservés jusqu'à l'échéance, puis 6 % ; annulation possible", async () => {
    const s = await seller("Desc vendeur", "volume", "active", "current_period_end = now() + interval '12 days'");
    const r = await changePlan((await loadOrg(s))!, "essentiel", await user());
    expect(r.kind).toBe("downgrade");
    let e = await getEntitlements(s);
    expect([e.plan, e.sellerCommissionRate, e.canExcelImport, e.pendingPlan]).toEqual(["volume", 0, true, "essentiel"]);
    // Annulation de la descente
    await cancelPendingDowngrade((await loadOrg(s))!, await user());
    e = await getEntitlements(s);
    expect([e.plan, e.pendingPlan]).toEqual(["volume", null]);
    // Nouvelle descente, puis échéance atteinte
    await changePlan((await loadOrg(s))!, "essentiel", await user());
    await db.query("update organizations set pending_plan_effective_at = now() - interval '1 minute' where id = $1", [s]);
    e = await getEntitlements(s);
    expect([e.plan, e.sellerCommissionRate, e.canExcelImport]).toEqual(["essentiel", 0.06, false]); // effectif sans attendre le cron
    await applyDueSubscriptionChanges();
    const o = await db.one<{ plan: string; pending_plan: string | null }>("select plan, pending_plan from organizations where id = $1", [s]);
    expect(o).toEqual({ plan: "essentiel", pending_plan: null });
  });

  it("défaut de paiement : droits conservés pendant la grâce, puis retour à Essentiel", async () => {
    const s = await seller("Grace vendeur", "volume", "active");
    await markSubscriptionPastDue(s);
    let e = await getEntitlements(s);
    expect([e.plan, e.inGrace, e.sellerCommissionRate]).toEqual(["volume", true, 0]);
    await db.query("update organizations set grace_until = now() - interval '1 minute' where id = $1", [s]);
    e = await getEntitlements(s);
    expect([e.plan, e.sellerCommissionRate]).toEqual(["essentiel", 0.06]);
    await applyDueSubscriptionChanges();
    expect((await db.one<{ plan: string }>("select plan from organizations where id = $1", [s]))!.plan).toBe("essentiel");
  });

  it("essai gratuit : droits actifs pendant l'essai, retour à Essentiel si non converti ; un seul essai", async () => {
    const s = await seller("Essai vendeur");
    await changePlan((await loadOrg(s))!, "volume", await user());
    let e = await getEntitlements(s);
    expect([e.plan, e.inTrial]).toEqual(["volume", true]);
    await db.query("update organizations set subscription_trial_ends_at = now() - interval '1 minute' where id = $1", [s]);
    expect((await getEntitlements(s)).plan).toBe("essentiel");
    await applyDueSubscriptionChanges();
    await changePlan((await loadOrg(s))!, "volume", await user());
    e = await getEntitlements(s);
    expect([e.plan, e.status, e.inTrial]).toEqual(["volume", "active", false]);
  });
});

describe("Webhooks Stripe (C1)", () => {
  const SECRET = "whsec_test_only_for_vitest";
  const signer = new Stripe("sk_test_signature_verification_only");
  const post = async (payload: string, sig: string) => {
    const { POST } = await import("@/app/api/stripe/webhook/route");
    return POST(new NextRequest("http://localhost/api/stripe/webhook", { method: "POST", body: payload, headers: { "stripe-signature": sig } }));
  };

  it("signature invalide : rejeté ; événement rejoué deux fois : un seul effet", async () => {
    process.env.STRIPE_WEBHOOK_SECRET = SECRET;
    await db.query("update plans set stripe_price_id = 'price_volume_test' where code = 'volume'");
    const s = await seller("Webhook vendeur", "essentiel", "none", "stripe_customer_id = 'cus_test_1'");
    const event = {
      id: "evt_test_replay_1",
      object: "event",
      type: "customer.subscription.updated",
      data: { object: { id: "sub_test_1", object: "subscription", customer: "cus_test_1", status: "active", cancel_at_period_end: false, trial_end: null,
        metadata: { organization_id: s }, items: { data: [{ id: "si_1", price: { id: "price_volume_test" }, current_period_end: Math.floor(Date.now() / 1000) + 86400 * 30 }] } } },
    };
    const payload = JSON.stringify(event);
    const bad = await post(payload, "t=1,v1=deadbeef");
    expect(bad.status).toBe(400);
    expect((await getEntitlements(s)).plan).toBe("essentiel");

    const sig = signer.webhooks.generateTestHeaderString({ payload, secret: SECRET });
    const r1 = await (await post(payload, sig)).json();
    const r2 = await (await post(payload, sig)).json();
    expect([r1.duplicate, r2.duplicate]).toEqual([false, true]);
    expect((await getEntitlements(s)).plan).toBe("volume");
    const n = await db.one<{ n: number }>("select count(*)::int as n from audit_log where organization_id = $1 and action = 'subscription.change'", [s]);
    expect(n!.n).toBe(1);
    delete process.env.STRIPE_WEBHOOK_SECRET;
  });
});

describe("Prévisions réservées à Connecté (complément n° 4, N1)", () => {
  const user = async () => (await db.one<{ id: string }>("select id from users limit 1"))!.id;

  it("colonne « Prévisions » de la matrice : non / non / oui ; acheteur seul en Connecté : oui", async () => {
    const ess = await getEntitlements(await seller("P ess"));
    const vol = await getEntitlements(await seller("P vol", "volume", "active"));
    const con = await getEntitlements(await seller("P con", "connecte", "active"));
    expect([ess.canForecast, vol.canForecast, con.canForecast]).toEqual([false, false, true]);
    expect([ess.forecastHorizonWeeks, con.forecastHorizonWeeks]).toEqual([0, 12]);
    const buyerOnly = await db.one<{ id: string }>(
      "insert into organizations(name, lat, lng, can_sell, can_buy, plan, subscription_status, address, city) values ('P acheteur con',48.6,7.75,false,true,'connecte','active','2 rue Test','Testville') returning id",
    );
    expect((await getEntitlements(buyerOnly!.id)).canForecast).toBe(true);
  });

  it("le droit vient de la grille (réglage forecast_plans), pas du code", async () => {
    const vol = await seller("P grille vol", "volume", "active");
    await db.query("insert into settings(key, value) values ('forecast_plans', $1) on conflict (key) do update set value = excluded.value", [JSON.stringify(["volume", "connecte"])]);
    expect((await getEntitlements(vol)).canForecast).toBe(true);
    await db.query("update settings set value = $1 where key = 'forecast_plans'", [JSON.stringify(["connecte"])]);
    expect((await getEntitlements(vol)).canForecast).toBe(false);
  });

  it("montée : déblocage immédiat ; descente : conservé jusqu'à l'échéance, puis verrouillé, données conservées", async () => {
    const s = await seller("P bascule");
    expect((await getEntitlements(s)).canForecast).toBe(false);
    await changePlan((await loadOrg(s))!, "connecte", await user());
    expect((await getEntitlements(s)).canForecast).toBe(true);
    await db.query("insert into supply_needs(organization_id, name, material, qty_kg_per_period) values ($1,'Besoin test','acier',1000)", [s]);
    await db.query("update organizations set subscription_status = 'active', current_period_end = now() + interval '10 days' where id = $1", [s]);
    const r = await changePlan((await loadOrg(s))!, "volume", await user());
    expect(r.kind).toBe("downgrade");
    const note = await db.one<{ body: string }>("select body from notifications where organization_id = $1 order by created_at desc limit 1", [s]);
    expect(note!.body).toMatch(/perdrez l'accès aux prévisions le/);
    expect((await getEntitlements(s)).canForecast).toBe(true);
    await db.query("update organizations set pending_plan_effective_at = now() - interval '1 minute' where id = $1", [s]);
    expect((await getEntitlements(s)).canForecast).toBe(false);
    expect((await db.one<{ n: number }>("select count(*)::int n from supply_needs where organization_id = $1", [s]))!.n).toBe(1);
  });

  it("défaut de paiement : prévisions conservées pendant la grâce, puis coupées", async () => {
    const s = await seller("P grace", "connecte", "active");
    await markSubscriptionPastDue(s);
    expect((await getEntitlements(s)).canForecast).toBe(true);
    await db.query("update organizations set grace_until = now() - interval '1 minute' where id = $1", [s]);
    expect((await getEntitlements(s)).canForecast).toBe(false);
  });

  it("frais d'installation : pas à la souscription, une seule fois à l'activation du connecteur", async () => {
    const { chargeConnectorSetupIfDue } = await import("@/server/billing");
    const s = await seller("P setup");
    await changePlan((await loadOrg(s))!, "connecte", await user());
    expect((await db.one<{ connector_setup_paid: boolean }>("select connector_setup_paid from organizations where id = $1", [s]))!.connector_setup_paid).toBe(false);
    const first = await chargeConnectorSetupIfDue(s, await user());
    const second = await chargeConnectorSetupIfDue(s, await user());
    expect([first.charged, first.cents, second.charged]).toEqual([true, 150000, false]);
  });
});
