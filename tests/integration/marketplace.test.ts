import { beforeAll, describe, expect, it } from "vitest";
import { testPhotos } from "./photo-helper";
import { getDb, migrate, type Db } from "@/server/db";
import { seed } from "@/server/seed";
import { createLot, findEligibleBuyers } from "@/server/lots";
import { confirmReception, markPaid, releasePayment, startPurchase } from "@/server/transactions";
import { pointEastOf } from "@/lib/geo";

let db: Db;
const ORIGIN = { lat: 48.58, lng: 7.75 };

async function makeOrg(name: string, lat: number, lng: number, opts: { sell?: boolean; buy?: boolean; plan?: string; sub?: string } = {}) {
  const r = await db.one<{ id: string }>(
    `insert into organizations(name, lat, lng, can_sell, can_buy, plan, subscription_status, address, city)
     values ($1,$2,$3,$4,$5,$6,$7,'1 rue Test','Testville') returning id`,
    [name, lat, lng, opts.sell ?? false, opts.buy ?? false, opts.plan ?? "essentiel", opts.sub ?? "none"],
  );
  return r!.id;
}

beforeAll(async () => {
  db = await getDb();
  await migrate(db);
  await seed(db);
});

describe("Rayon de mise en relation (PostGIS-équivalent, distance_km)", () => {
  it("une chute à 51 km n'apparaît pas pour un acheteur à rayon 50 km ; à 49 km, si", async () => {
    const seller = await makeOrg("Vendeur test rayon", ORIGIN.lat, ORIGIN.lng, { sell: true });
    const p49 = pointEastOf(ORIGIN.lat, ORIGIN.lng, 49);
    const p51 = pointEastOf(ORIGIN.lat, ORIGIN.lng, 51);
    const b49 = await makeOrg("Acheteur 49 km", p49.lat, p49.lng, { buy: true });
    const b51 = await makeOrg("Acheteur 51 km", p51.lat, p51.lng, { buy: true });
    for (const [id, p] of [[b49, p49], [b51, p51]] as const)
      await db.query("insert into buyer_alerts(organization_id, material, lat, lng, radius_km) values ($1,'cuivre_laiton',$2,$3,50)", [id, p.lat, p.lng]);
    const lot = await createLot(seller, { material: "cuivre_laiton", estimated_weight_kg: 120, price_per_t_eur: 3000 }, { source: "manuel", seedPhotos: await testPhotos(db) }, db);
    const ids = (await findEligibleBuyers(lot, db)).map((b) => b.organization_id);
    expect(ids).toContain(b49);
    expect(ids).not.toContain(b51);
  });
});

describe("Achat, paiement sécurisé et libération", () => {
  it("lot 1 000 € : 1 060 € acheteur / 940 € vendeur Essentiel ; pas de double paiement ; pas de libération sans réception", async () => {
    const seller = await makeOrg("Vendeur essentiel", ORIGIN.lat, ORIGIN.lng, { sell: true });
    const buyer = await makeOrg("Acheteur", ORIGIN.lat + 0.1, ORIGIN.lng, { buy: true });
    const user = (await db.one<{ id: string }>("select id from users limit 1"))!.id;
    // 2 t d'acier à 500 €/t = 1 000 €
    const lot = await createLot(seller, { material: "acier", estimated_weight_kg: 2000, price_per_t_eur: 500 }, { source: "manuel", seedPhotos: await testPhotos(db) }, db);
    expect(Number(lot.total_price_cents)).toBe(100_000);

    const { tx, url } = await startPurchase({ lotId: lot.id, buyerOrgId: buyer, userId: user, logistics: "enlevement" });
    expect(url).toBe(`/app/acheter/paiement/${tx.id}`); // mode simulé sans Stripe
    expect(Number(tx.buyer_total_cents)).toBe(106_000);
    expect(Number(tx.seller_net_cents)).toBe(94_000);
    expect(Number(tx.platform_revenue_cents)).toBe(12_000);

    await expect(startPurchase({ lotId: lot.id, buyerOrgId: buyer, userId: user, logistics: "enlevement" })).rejects.toThrow(/plus disponible/);

    const first = await markPaid(tx.id);
    expect(first.alreadyPaid).toBe(false);
    const second = await markPaid(tx.id);
    expect(second.alreadyPaid).toBe(true);
    const paidCount = await db.one<{ n: number }>("select count(*)::int as n from audit_log where action = 'transaction.paid' and target_id = $1", [tx.id]);
    expect(paidCount!.n).toBe(1);

    const early = await releasePayment(tx.id);
    expect(early.released).toBe(false);

    const docs = await db.query<{ kind: string }>("select kind from documents where transaction_id = $1", [tx.id]);
    expect(docs.map((d) => d.kind).sort()).toEqual(["cession", "facture", "facture"]);

    const done = await confirmReception(tx.id, buyer, 1950, user);
    expect(done.released).toBe(true);
    const final = await db.one<{ status: string; lot_status: string }>(
      "select t.status, l.status as lot_status from transactions t join lots l on l.id = t.lot_id where t.id = $1",
      [tx.id],
    );
    expect(final).toEqual({ status: "libere", lot_status: "cloture" });
  });

  it("vendeur abonné : reçoit 1 000 €, plateforme 60 €", async () => {
    const seller = await makeOrg("Vendeur abonné", ORIGIN.lat, ORIGIN.lng, { sell: true, plan: "volume", sub: "active" });
    const buyer = await makeOrg("Acheteur 2", ORIGIN.lat + 0.1, ORIGIN.lng, { buy: true });
    const user = (await db.one<{ id: string }>("select id from users limit 1"))!.id;
    const lot = await createLot(seller, { material: "acier", estimated_weight_kg: 2000, price_per_t_eur: 500 }, { source: "manuel", seedPhotos: await testPhotos(db) }, db);
    const { tx } = await startPurchase({ lotId: lot.id, buyerOrgId: buyer, userId: user, logistics: "enlevement" });
    expect(Number(tx.buyer_total_cents)).toBe(106_000);
    expect(Number(tx.seller_net_cents)).toBe(100_000);
    expect(Number(tx.platform_revenue_cents)).toBe(6_000);
  });
});
