import { beforeAll, describe, expect, it } from "vitest";
import { testPhotos } from "./photo-helper";
import { getDb, migrate, type Db } from "@/server/db";
import { seed } from "@/server/seed";
import { createLot, publishLot } from "@/server/lots";
import { startPurchase } from "@/server/transactions";
import { confirmCheck, duplicateLot, duplicateMany, lineageIds, sendDueReminders, setReminder, soldCount } from "@/server/republish";
import { listLotDocuments } from "@/server/lot-documents";
import { countLotPhotos } from "@/server/photos";

let db: Db;
let user: string;

async function makeOrg(name: string, opts: { sell?: boolean; buy?: boolean; plan?: string } = {}) {
  return (await db.one<{ id: string }>(
    `insert into organizations(name, lat, lng, can_sell, can_buy, plan, subscription_status, address, city)
     values ($1,48.58,7.75,$2,$3,$4,$5,'1 rue Test','Testville') returning id`,
    [name, opts.sell ?? true, opts.buy ?? false, opts.plan ?? "essentiel", opts.plan && opts.plan !== "essentiel" ? "active" : "none"],
  ))!.id;
}

async function soldLot(seller: string, buyer: string) {
  const lot = await createLot(
    seller,
    { material: "acier", estimated_weight_kg: 1200, price_per_t_eur: 400, specs: { nuance: "S235JR", numero_coulee: "C-42" }, spec_provenance: { nuance: "declare" } },
    { source: "manuel", seedPhotos: await testPhotos(db) },
    db,
  );
  // Certificat du lot d'origine, confirmé pour CE lot.
  await db.query(
    "insert into lot_documents(lot_id, organization_id, kind, storage_path, filename, mime, size_bytes, justifies, confirmed) values ($1,$2,'certificat_3_1','docs/test.pdf','cert.pdf','application/pdf',10,'{nuance}',true)",
    [lot.id, seller],
  );
  await db.query("update lots set actual_weight_kg = 1180 where id = $1", [lot.id]);
  const { tx } = await startPurchase({ lotId: lot.id, buyerOrgId: buyer, userId: user, logistics: "enlevement" });
  await db.query("update transactions set status = 'paye' where id = $1", [tx.id]);
  return lot;
}

beforeAll(async () => {
  db = await getDb();
  await migrate(db);
  await seed(db);
  user = (await db.one<{ id: string }>("select id from users limit 1"))!.id;
});

describe("Remettre en vente un lot vendu", () => {
  it("brouillon à confirmer ; rien d'interdit n'est copié ; publication en 3 confirmations", async () => {
    const seller = await makeOrg("Vendeur remise");
    const buyer = await makeOrg("Acheteur remise", { sell: false, buy: true });
    const src = await soldLot(seller, buyer);
    expect(await soldCount(src.id, db)).toBe(1);

    const lot = await duplicateLot(seller, src.id, { userId: user });
    expect(lot.status).toBe("brouillon");
    expect(lot.source_lot_id).toBe(src.id);
    expect(lot.actual_weight_kg).toBeNull();
    expect((lot.specs as Record<string, unknown>).numero_coulee).toBeUndefined();
    expect((await db.one<{ hazard_declared_at: string | null }>("select hazard_declared_at from lots where id=$1", [lot.id]))!.hazard_declared_at).toBeNull();
    expect((await db.one<{ n: number }>("select count(*)::int n from transactions where lot_id = $1", [lot.id]))!.n).toBe(0);
    expect((await db.one<{ n: number }>("select count(*)::int n from messages where lot_id = $1", [lot.id]))!.n).toBe(0);
    expect(await countLotPhotos(lot.id, db)).toBe(1);
    expect(await countLotPhotos(lot.id, db, { confirmedOnly: true })).toBe(0);
    // Document repris : invisible pour l'acheteur tant qu'il n'est pas confirmé pour ce lot.
    expect(await listLotDocuments(lot.id, { isOwner: false, loggedIn: true })).toEqual([]);
    expect((await listLotDocuments(lot.id, { isOwner: true, loggedIn: true })).length).toBe(1);
    // Même lignée : rattachement au même « flux ».
    expect((await lineageIds(lot.id, db)).sort()).toEqual([src.id, lot.id].sort());

    await expect(publishLot(lot.id, db, { enforce: false })).rejects.toThrow(/photo/i);
    await confirmCheck(seller, lot.id, { check: "photos", mode: "keep" }, user);
    await expect(publishLot(lot.id, db, { enforce: false })).rejects.toThrow(/quantité/);
    await confirmCheck(seller, lot.id, { check: "quantity", weight_kg: "900" }, user);
    await confirmCheck(seller, lot.id, { check: "price", price_per_t_eur: "380" }, user);
    await expect(publishLot(lot.id, db, { enforce: false })).rejects.toThrow(/documents/);
    await db.query("delete from lot_documents where lot_id = $1", [lot.id]);
    const pub = await publishLot(lot.id, db, { enforce: false });
    expect(pub.status).toBe("publie");
    expect(Number(pub.estimated_weight_kg)).toBe(900);
    expect(Number(pub.total_price_cents)).toBe(34200);
    // Le lot d'origine garde sa photo et son document.
    expect(await countLotPhotos(src.id, db)).toBe(1);
    expect((await listLotDocuments(src.id, { isOwner: true, loggedIn: true })).length).toBe(1);
  });

  it("photos retirées sans nouvelle photo : publication impossible", async () => {
    const seller = await makeOrg("Vendeur sans photo");
    const src = await createLot(seller, { material: "bois", estimated_weight_kg: 300, price_per_t_eur: 80 }, { source: "manuel", seedPhotos: await testPhotos(db) }, db);
    const lot = await duplicateLot(seller, src.id);
    await confirmCheck(seller, lot.id, { check: "photos", mode: "drop" });
    await confirmCheck(seller, lot.id, { check: "quantity", weight_kg: 300 });
    await confirmCheck(seller, lot.id, { check: "price", price_per_t_eur: 80 });
    await expect(publishLot(lot.id, db, { enforce: false })).rejects.toThrow(/photo/i);
    expect(await countLotPhotos(src.id, db)).toBe(1);
  });

  it("une autre organisation ne peut ni dupliquer ni confirmer", async () => {
    const seller = await makeOrg("Vendeur propriétaire");
    const other = await makeOrg("Organisation tierce");
    const src = await createLot(seller, { material: "acier", estimated_weight_kg: 300, price_per_t_eur: 300 }, { source: "manuel", seedPhotos: await testPhotos(db) }, db);
    await expect(duplicateLot(other, src.id)).rejects.toThrow(/introuvable/);
    const lot = await duplicateLot(seller, src.id);
    await expect(confirmCheck(other, lot.id, { check: "quantity", weight_kg: 10 })).rejects.toThrow(/introuvable/);
  });

  it("dépôt programmé : publié, visible, non achetable avant la date", async () => {
    const seller = await makeOrg("Vendeur programmé");
    const buyer = await makeOrg("Acheteur pressé", { sell: false, buy: true });
    const src = await createLot(seller, { material: "aluminium", estimated_weight_kg: 300, price_per_t_eur: 900 }, { source: "manuel", seedPhotos: await testPhotos(db) }, db);
    const lot = await duplicateLot(seller, src.id, { availableFrom: new Date(Date.now() + 7 * 86400_000) });
    await confirmCheck(seller, lot.id, { check: "photos", mode: "keep" });
    await confirmCheck(seller, lot.id, { check: "quantity", weight_kg: 250 });
    await confirmCheck(seller, lot.id, { check: "price", price_per_t_eur: 900 });
    expect((await publishLot(lot.id, db, { enforce: false })).status).toBe("publie");
    await expect(startPurchase({ lotId: lot.id, buyerOrgId: buyer, userId: user, logistics: "enlevement" })).rejects.toThrow(/disponible à partir/);
  });

  it("sélection multiple : réservée à Volume / Connecté, crée N brouillons", async () => {
    const ess = await makeOrg("Vendeur Essentiel");
    const a = await createLot(ess, { material: "acier", estimated_weight_kg: 100, price_per_t_eur: 300 }, { source: "manuel", seedPhotos: await testPhotos(db) }, db);
    await expect(duplicateMany(ess, [a.id])).rejects.toThrow(/Volume/);
    const vol = await makeOrg("Vendeur Volume", { plan: "volume" });
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) ids.push((await createLot(vol, { material: "bois", estimated_weight_kg: 100 + i, price_per_t_eur: 80 }, { source: "manuel", seedPhotos: await testPhotos(db) }, db)).id);
    const out = await duplicateMany(vol, ids);
    expect(out).toHaveLength(3);
    expect(out.every((l) => l.status === "brouillon" && ids.includes(l.source_lot_id!))).toBe(true);
  });

  it("rappel hebdomadaire : une notification par jour prévu, jamais de publication", async () => {
    const seller = await makeOrg("Vendeur rappel");
    const src = await createLot(seller, { material: "acier", estimated_weight_kg: 100, price_per_t_eur: 300 }, { source: "manuel", seedPhotos: await testPhotos(db) }, db);
    const now = new Date();
    await setReminder(seller, src.id, now.getDay());
    const before = (await db.one<{ n: number }>("select count(*)::int n from lots where seller_org_id = $1", [seller]))!.n;
    expect(await sendDueReminders(now)).toBeGreaterThanOrEqual(1);
    expect(await sendDueReminders(now)).toBe(0);
    expect((await db.one<{ n: number }>("select count(*)::int n from notifications where organization_id = $1 and kind = 'lot.republish_reminder'", [seller]))!.n).toBe(1);
    expect((await db.one<{ n: number }>("select count(*)::int n from lots where seller_org_id = $1", [seller]))!.n).toBe(before);
  });
});
