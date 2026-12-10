import { beforeAll, describe, expect, it } from "vitest";
import { getDb, migrate, type Db } from "@/server/db";
import { seed } from "@/server/seed";
import { seedDemoFlowsIfMissing } from "@/server/seed-flows";
import { seedDemoLarge, type DemoLargeReport } from "@/server/seed-demo-large";
import { getEntitlements } from "@/server/entitlements";
import { listNeeds } from "@/server/supply";
import { LARGE_FLOWS } from "@/lib/forecast/synthetic";

/** Jeu de démonstration étendu (chantier O) : volumes attendus, étiquetage « démo », compte connecte@demo. */
let db: Db;
let report: DemoLargeReport | null;
const now = new Date();

beforeAll(async () => {
  db = await getDb();
  await migrate(db);
  await seed(db);
  await seedDemoFlowsIfMissing(db, now);
  const t0 = Date.now();
  report = await db.tx((q) => seedDemoLarge(q, now));
  expect(Date.now() - t0).toBeLessThan(90_000);
}, 240_000);

describe("Jeu de démonstration étendu", () => {
  it("respecte les volumes du cahier des charges", () => {
    expect(report).not.toBeNull();
    const r = report!;
    expect(r.sellers).toBeGreaterThanOrEqual(30);
    expect(r.buyers).toBeGreaterThanOrEqual(25);
    expect(r.flows).toBeGreaterThanOrEqual(40);
    expect(r.flows).toBeLessThanOrEqual(60);
    expect(r.historicalLots).toBeGreaterThanOrEqual(800);
    expect(r.historicalLots).toBeLessThanOrEqual(1500);
    expect(r.transactions).toBeGreaterThanOrEqual(500);
    expect(r.transactions).toBeLessThanOrEqual(900);
    expect(r.onlineLots).toBeGreaterThanOrEqual(60);
    expect(r.onlineLots).toBeLessThanOrEqual(100);
    expect(r.needs).toBeGreaterThanOrEqual(15);
    expect(r.needs).toBeLessThanOrEqual(25);
  });

  it("couvre tous les profils, dont un flux interrompu puis repris, sur 24 mois", async () => {
    expect(new Set(LARGE_FLOWS.map((f) => f.profile)).size).toBe(11);
    expect(LARGE_FLOWS.some((f) => f.profile === "interrompu")).toBe(true);
    const w = await db.one<{ n: number }>("select max(n)::int n from (select count(*) n from flow_observations o join supply_flows f on f.id = o.flow_id where f.spec_cluster like 'demo|L%' group by f.id) x");
    expect(w!.n).toBeGreaterThanOrEqual(100);
  });

  it("étiquette tout en démo", async () => {
    const orgs = await db.query<{ name: string }>("select o.name from organizations o join memberships m on m.organization_id = o.id join users u on u.id = m.user_id where u.email like 'reseau.%@demo' or u.email = 'connecte@demo'");
    expect(orgs.length).toBe(56);
    expect(orgs.every((o) => o.name.includes("(démo)"))).toBe(true);
    expect((await db.one<{ n: number }>("select count(*)::int n from supply_flows where spec_cluster like 'demo|L%' and not demo"))!.n).toBe(0);
    expect((await db.one<{ n: number }>("select count(*)::int n from lot_documents where kind = 'certificat_3_1' and demo"))!.n).toBeGreaterThan(1);
    expect((await db.one<{ n: number }>("select count(*)::int n from lots where reference like 'DEMO-H-%' and description not like '%démonstration%'"))!.n).toBe(0);
  });

  it("connecte@demo : formule Connecté, vend et achète, au moins 6 besoins contrastés", async () => {
    const org = (await db.one<{ id: string; can_sell: boolean; can_buy: boolean }>(
      "select o.id, o.can_sell, o.can_buy from organizations o join memberships m on m.organization_id = o.id join users u on u.id = m.user_id where u.email = 'connecte@demo'",
    ))!;
    expect(org.can_sell && org.can_buy).toBe(true);
    expect((await getEntitlements(org.id)).canForecast).toBe(true);
    const needs = await listNeeds(org.id);
    expect(needs.length).toBeGreaterThanOrEqual(6);
    const probs = needs.map((n) => n.coverage?.probability).filter((p): p is number => p != null);
    expect(Math.max(...probs)).toBeGreaterThanOrEqual(0.9);
    expect(Math.min(...probs)).toBeLessThanOrEqual(0.1);
    expect(probs.some((p) => p > 0.3 && p < 0.85)).toBe(true);
  });

  it("idempotent", async () => {
    expect(await db.tx((q) => seedDemoLarge(q, now))).toBeNull();
  });
});
