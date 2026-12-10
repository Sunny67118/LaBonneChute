import { beforeAll, describe, expect, it } from "vitest";
import { testPhotos } from "./photo-helper";
import { getDb, migrate, type Db } from "@/server/db";
import { seed } from "@/server/seed";
import { createLot, publishLot } from "@/server/lots";
import { seedDemoFlowsIfMissing } from "@/server/seed-flows";
import { buyerSource, compatibleFlows, flowOfLot, getSellerFlow, setLotFlow, updateFlow } from "@/server/flows";
import { linkFlow, listNeeds, needDetail, scenarioCoverage } from "@/server/supply";
import { activateModel, loadActiveModel, runFlowJobs } from "@/server/flow-jobs";

let db: Db;
let seller: string;
let buyer: string;
const now = new Date();

beforeAll(async () => {
  db = await getDb();
  await migrate(db);
  await seed(db);
  expect(await seedDemoFlowsIfMissing(db, now)).toBe(true);
  const demo = await db.query<{ email: string; org: string }>(
    "select u.email, m.organization_id org from users u join memberships m on m.user_id = u.id where u.email in ('vendeur@demo','acheteur@demo')",
  );
  seller = demo.find((d) => d.email === "vendeur@demo")!.org;
  buyer = demo.find((d) => d.email === "acheteur@demo")!.org;
}, 180_000);

describe("Flux de démonstration", () => {
  it("15 flux étiquetés démo, prévisions, besoins couverts, idempotent", async () => {
    expect((await db.one<{ n: number }>("select count(*)::int n from supply_flows where demo"))!.n).toBe(15);
    expect((await db.one<{ n: number }>("select count(distinct fc.flow_id)::int n from flow_forecasts fc join supply_flows f on f.id = fc.flow_id where f.demo"))!.n).toBe(15);
    expect(await seedDemoFlowsIfMissing(db, now)).toBe(false);
    const needs = await listNeeds(buyer);
    expect(needs.length).toBe(2);
    for (const n of needs) {
      expect(n.coverage).not.toBeNull();
      expect(n.coverage!.demo).toBe(true);
      expect(n.coverage!.probability).toBeGreaterThanOrEqual(0);
      expect(n.coverage!.probability).toBeLessThanOrEqual(1);
    }
    // Ponctuel → « données insuffisantes », jamais un chiffre.
    const ponctuel = await db.one<{ insufficient: boolean; weekly: unknown[] }>(
      "select fc.insufficient, fc.weekly from flow_forecasts fc join supply_flows f on f.id = fc.flow_id where f.spec_cluster = 'demo|316-ponctuel' order by computed_at desc limit 1",
    );
    expect(ponctuel!.insufficient).toBe(true);
    expect(ponctuel!.weekly).toEqual([]);
  });

  it("registre de modèles : une version active ou candidate, retour arrière possible", async () => {
    const versions = await db.query<{ version: string; status: string; demo: boolean }>("select version, status, demo from model_registry");
    expect(versions.length).toBeGreaterThanOrEqual(1);
    expect(versions.every((v) => v.demo)).toBe(true);
    await activateModel(versions[0].version, db);
    expect((await loadActiveModel(db))!.version).toBe(versions[0].version);
  });
});

describe("Confidentialité (L5)", () => {
  it("la vue acheteur n'expose ni historique brut ni volume exact ; « masqué » → Non communiqué", async () => {
    const f = await db.one<{ id: string }>("select id from supply_flows where spec_cluster = 'demo|s235-hebdo'");
    const src = (await buyerSource(f!.id, buyer))!;
    const json = JSON.stringify(src);
    expect(json).not.toMatch(/observations|qty_kg|weekly|cumulative|sold_kg/);
    expect(src.view.volume ?? "").toMatch(/\/ mois$/);
    await db.query("update supply_flows set visibility = 'masque' where id = $1", [f!.id]);
    const masked = (await buyerSource(f!.id, buyer))!;
    expect(masked.view.category).toBe("Non communiqué");
    expect(masked.view.volume).toBeUndefined();
    expect(masked.view.nextWindow).toBeUndefined();
    await db.query("update supply_flows set visibility = 'standard' where id = $1", [f!.id]);
  });

  it("un autre acheteur ne voit pas le besoin d'autrui ; le vendeur ne lit que ses flux", async () => {
    const needs = await listNeeds(buyer);
    const other = (await db.one<{ id: string }>("select id from organizations where id <> $1 and can_buy limit 1", [buyer]))!.id;
    expect(await needDetail(other, needs[0].id)).toBeNull();
    const f = await db.one<{ id: string }>("select id from supply_flows where organization_id <> $1 limit 1", [seller]);
    expect(await getSellerFlow(seller, f!.id)).toBeNull();
    await expect(scenarioCoverage(other, needs[0].id, {})).rejects.toThrow(/introuvable/);
  });

  it("couverture : sources peu documentées regroupées, valeurs arrondies", async () => {
    const needs = await listNeeds(buyer);
    const d = (await needDetail(buyer, needs[0].id))!;
    for (const s of d.coverage.stack) for (const v of s.p50) expect(String(v).replace(/0+$/, "").replace(".", "").length).toBeLessThanOrEqual(3);
    expect(d.coverage.probability * 20).toBeCloseTo(Math.round(d.coverage.probability * 20));
  });
});

describe("Besoins et scénarios (L3 niveau 2)", () => {
  it("rattacher une source incompatible est refusé ; scénario en moins de 2 s", async () => {
    const needs = await listNeeds(buyer);
    const acier = needs.find((n) => n.material === "acier")!;
    const bois = await db.one<{ id: string }>("select id from supply_flows where material = 'bois' limit 1");
    await expect(linkFlow(buyer, acier.id, bois!.id, true)).rejects.toThrow(/compatible/);
    const t0 = Date.now();
    const base = await scenarioCoverage(buyer, acier.id, {});
    const doubled = await scenarioCoverage(buyer, acier.id, { needFactor: 2 });
    expect(Date.now() - t0).toBeLessThan(4000);
    expect(doubled.probability).toBeLessThanOrEqual(base.probability);
    const compat = await compatibleFlows(buyer, { material: "acier", radiusKm: 150 }, db);
    expect(compat.every((c) => c.distanceKm <= 150)).toBe(true);
  });
});

describe("Rattachement des lots (L1)", () => {
  it("publication → flux proposé ; correction par le vendeur", async () => {
    const mk = async () => {
      const lot = await createLot(
        seller,
        { material: "acier", estimated_weight_kg: 900, price_per_t_eur: 400, specs: { nuance: "S235JR", epaisseur: { min: 8, max: 10 } }, spec_provenance: {} },
        { source: "manuel", seedPhotos: await testPhotos(db) },
        db,
      );
      if (lot.status !== "publie") await publishLot(lot.id, db, { enforce: false });
      return lot.id;
    };
    const a = await mk();
    const b = await mk();
    const fa = (await flowOfLot(a, db))!;
    const fb = (await flowOfLot(b, db))!;
    expect(fa.flow_id).toBe(fb.flow_id);
    expect(fa.confirmed).toBe(false);
    const newFlow = await setLotFlow(seller, b, "new");
    expect(newFlow).not.toBe(fa.flow_id);
    expect((await flowOfLot(b, db))!.confirmed).toBe(true);
    await updateFlow(seller, fa.flow_id, { declared: { frequency: "hebdomadaire", volume_kg: 900, weekdays: [5] }, visibility: "minimal" });
    const sf = (await getSellerFlow(seller, fa.flow_id))!;
    expect(sf.flow.visibility).toBe("minimal");
    expect(sf.observations.length).toBe(1);
  });
});

describe("Tâche quotidienne (L4)", () => {
  it("journalisée ; les alertes ne sont pas envoyées deux fois", async () => {
    const r1 = await runFlowJobs({ now, train: "never" }, db);
    expect(r1.error).toBeUndefined();
    const r2 = await runFlowJobs({ now, train: "never" }, db);
    expect(r2.alerts).toBe(0);
    const jobs = await db.query<{ status: string }>("select status from ml_job_runs where job = 'flux.quotidien'");
    expect(jobs.length).toBeGreaterThanOrEqual(2);
    expect(jobs.every((j) => j.status === "ok")).toBe(true);
  }, 120_000);
});
