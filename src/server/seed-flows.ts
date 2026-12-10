import "server-only";
import type { Queryable } from "./db";
import { DEMO_ANCHOR_KEY, forecastAll, trainAndRegister, upsertDemoObservations } from "./flow-jobs";
import { computeCoverage, saveCoverageRun, type NeedRow } from "./supply";
import { mlEnabled } from "./flows";
import { SYNTH_FLOWS } from "@/lib/forecast/synthetic";

/**
 * Flux de démonstration (chantier L7) : ~15 flux synthétiques rattachés à des vendeurs FICTIFS, étiquetés
 * « Données de démonstration » (supply_flows.demo = true), deux besoins pour le compte acheteur de démo,
 * prévisions initiales et premier entraînement. Une seule fois (repère `demo_flows_anchor` = date d'ancrage :
 * la tâche quotidienne prolonge ensuite les séries sans réécrire le passé).
 */

const FOR_DEMO_SELLER = ["s235-hebdo", "s275-rupture", "304l-mensuel"];

const DEMO_NEEDS = [
  { name: "Acier de construction pour l'atelier", material: "acier", qty: 4000, period: 4, reaction: 10, tolerance: 10, codes: ["s235-hebdo", "s355-saison", "dc01-declin", "s275-rupture"] },
  { name: "Bois massif pour le mobilier", material: "bois", qty: 1500, period: 4, reaction: 14, tolerance: 15, codes: ["chene-hebdo", "sapin-saison"] },
];

export async function seedDemoFlowsIfMissing(q: Queryable, now = new Date()): Promise<boolean> {
  const done = await q.one("select 1 from settings where key = $1", [DEMO_ANCHOR_KEY]);
  if (done) return false;
  const demo = await q.query<{ email: string; org: string }>(
    "select u.email, m.organization_id org from users u join memberships m on m.user_id = u.id where u.email in ('vendeur@demo','acheteur@demo')",
  );
  const seller = demo.find((d) => d.email === "vendeur@demo")?.org;
  const buyer = demo.find((d) => d.email === "acheteur@demo")?.org;
  if (!seller || !buyer) return false;
  const others = await q.query<{ id: string }>("select id from organizations where can_sell and id <> $1 and id <> $2 and lat is not null order by created_at, name limit 40", [seller, buyer]);
  if (!others.length) return false;

  const ids = new Map<string, string>();
  let k = 0;
  for (const spec of SYNTH_FLOWS) {
    const org = FOR_DEMO_SELLER.includes(spec.code) ? seller : others[k++ % others.length].id;
    const f = await q.one<{ id: string }>(
      `insert into supply_flows(organization_id, material, spec_cluster, label, declared, lat, lng, reference_specs, demo)
       select $1, $2, $3, $4, $5, o.lat, o.lng, $6, true from organizations o where o.id = $1
       on conflict (organization_id, spec_cluster) do update set updated_at = now() returning id`,
      [org, spec.material, `demo|${spec.code}`, `${spec.label}`, spec.declared ? JSON.stringify(spec.declared) : null, JSON.stringify({ designation: spec.designation, nuance: spec.designation })],
    );
    ids.set(spec.code, f!.id);
    await upsertDemoObservations(f!.id, spec.code, now, now, q);
  }
  await q.query(
    `insert into settings(key, value, description) values ($1, $2, 'Date d''ancrage des flux de démonstration (séries prolongées sans réécrire le passé)')
     on conflict (key) do nothing`,
    [DEMO_ANCHOR_KEY, JSON.stringify(now.toISOString())],
  );

  // Premier modèle (si le ML est activé) puis prévisions de tous les flux.
  if (await mlEnabled(q)) await trainAndRegister(now, q);
  await forecastAll(now, q);

  for (const n of DEMO_NEEDS) {
    const need = await q.one<NeedRow>(
      `insert into supply_needs(organization_id, name, material, qty_kg_per_period, period_weeks, reaction_days, tolerance_pct, radius_km)
       values ($1,$2,$3,$4,$5,$6,$7,150) returning *`,
      [buyer, n.name, n.material, n.qty, n.period, n.reaction, n.tolerance],
    );
    for (const c of n.codes) await q.query("insert into need_flow_links(need_id, flow_id) values ($1,$2) on conflict do nothing", [need!.id, ids.get(c)]);
    await saveCoverageRun(need!.id, await computeCoverage(need!, null, q, now), q);
  }
  await q.query("insert into flow_follows(flow_id, organization_id) values ($1,$2) on conflict do nothing", [ids.get("mdf-declare"), buyer]);
  return true;
}
