import "server-only";
import bcrypt from "bcryptjs";
import type { Queryable } from "./db";
import { DEMO_PASSWORD } from "./seed";
import { createLot, publishLot } from "./lots";
import { seedPhotoFactory } from "./seed-photos";
import { demoCertificatePdf, demoSpecs } from "./seed-specs";
import { saveLotSpecs } from "./specs";
import { putFile } from "./storage";
import { getEntitlements } from "./entitlements";
import { DEMO_ANCHOR_KEY, forecastAll, supplyAlerts, trainAndRegister, upsertDemoObservations } from "./flow-jobs";
import { computeCoverage, saveCoverageRun, type NeedRow } from "./supply";
import { mlEnabled } from "./flows";
import { computeFees } from "@/lib/pricing";
import { haversineKm } from "@/lib/geo";
import { Rng, seedOf } from "@/lib/forecast/rng";
import { LARGE_FLOWS, generateFlow, type SynthSpec } from "@/lib/forecast/synthetic";

/**
 * Jeu de démonstration étendu (chantier O). TOUT est fictif et étiqueté « démo » :
 * - 30 vendeurs et 25 acheteurs fictifs en Alsace (noms suffixés « (démo) », SIRET fictifs 00000…, e-mails @demo) ;
 * - le compte `connecte@demo` (vend et achète, formule Connecté) ;
 * - 48 flux de démonstration (24 mois de séries hebdomadaires, tous les profils, dont 3 « interrompus puis repris ») ;
 * - ~1 150 lots historiques (échantillon déterministe des dépôts : la série hebdomadaire du flux reste la référence),
 *   ~700 ventes, 80 lots en ligne avec fiche complète (dont des certificats FICTIFS étiquetés « démonstration ») ;
 * - besoins (dont 6 contrastés pour `connecte@demo`), sources suivies, modèle entraîné, prévisions, couvertures, alertes.
 *
 * Ajouté une seule fois (repère `demo_large_version`). S'appuie sur le seed de base (régions, réglages, flux de base).
 * Déterministe : même graine, même date d'ancrage → mêmes données.
 */
export const DEMO_LARGE_MARKER = "demo_large_version";
const VERSION = 1;
const HIST_TARGET = 1150;
const ONLINE_LOTS = 80;

const TOWNS: [string, number, number, string][] = [
  ["Strasbourg", 48.5734, 7.7521, "67000"], ["Illkirch", 48.5297, 7.7147, "67400"], ["Schiltigheim", 48.6056, 7.75, "67300"], ["Haguenau", 48.8156, 7.7906, "67500"],
  ["Molsheim", 48.5417, 7.4922, "67120"], ["Obernai", 48.4622, 7.4817, "67210"], ["Sélestat", 48.2594, 7.4542, "67600"], ["Colmar", 48.0794, 7.3585, "68000"],
  ["Mulhouse", 47.7508, 7.3359, "68100"], ["Saverne", 48.7414, 7.3622, "67700"], ["Erstein", 48.4228, 7.6625, "67150"], ["Brumath", 48.7333, 7.7097, "67170"],
  ["Guebwiller", 47.9097, 7.2106, "68500"], ["Rixheim", 47.75, 7.4, "68170"], ["Bischwiller", 48.7667, 7.8569, "67240"], ["Geispolsheim", 48.5156, 7.6447, "67118"],
];
const SELL_KIND: Record<string, string> = { acier: "Métallerie", inox: "Inox Process", aluminium: "Menuiserie Alu", cuivre_laiton: "Décolletage", bois: "Menuiserie", plastique: "Plasturgie" };
const BUY_KIND = ["Fablab", "Ferronnerie", "Atelier d'insertion", "Mobilier", "Serres et Vérandas", "Ébénisterie", "Prototypage", "Agencement", "Signalétique", "Carrosserie"];
const PRICE: Record<string, [number, number]> = { acier: [320, 480], inox: [950, 1500], aluminium: [950, 1450], cuivre_laiton: [3600, 5400], bois: [90, 400], plastique: [180, 1000] };
const formOf = (label: string) =>
  /tôle/i.test(label) ? "tôle" : /tube/i.test(label) ? "tube" : /rond|barre|fers plats/i.test(label) ? "barre" : /profilé/i.test(label) ? "profilé" : /plaque|pvc/i.test(label) ? "plaque" : /panneau/i.test(label) ? "panneau" : "vrac";


const isoDays = (d: Date, days: number) => new Date(d.getTime() + days * 86400_000).toISOString();

async function bulk<T extends object>(q: Queryable, rows: T[], sql: (json: string) => [string, unknown[]], size = 300): Promise<Record<string, string>[]> {
  const out: Record<string, string>[] = [];
  for (let i = 0; i < rows.length; i += size) {
    const [text, params] = sql(JSON.stringify(rows.slice(i, i + size)));
    out.push(...(await q.query<Record<string, string>>(text, params)));
  }
  return out;
}

export async function demoLargeDone(q: Queryable) {
  return !!(await q.one("select 1 from settings where key = $1", [DEMO_LARGE_MARKER]));
}

export interface DemoLargeReport {
  sellers: number;
  buyers: number;
  flows: number;
  historicalLots: number;
  transactions: number;
  onlineLots: number;
  needs: number;
  alerts: number;
  model: string | null;
  ms: number;
}

export async function seedDemoLarge(q: Queryable, now = new Date()): Promise<DemoLargeReport | null> {
  if (await demoLargeDone(q)) return null;
  const base = await q.one<{ n: number }>("select count(*)::int n from organizations");
  if (!base?.n) throw new Error("Lancez d'abord le seed de base (npm run seed:demo).");
  const t0 = Date.now();
  const rng = new Rng(seedOf("lbc-demo-large-data"));
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rng.next() * a.length)]!;
  const between = (a: number, b: number) => a + rng.next() * (b - a);
  const tStart = (await q.one<{ t: string }>("select now()::text t"))!.t;
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const region = await q.one<{ id: string }>("select id from regions order by created_at limit 1");
  const anchorRow = await q.one<{ value: unknown }>("select value from settings where key = $1", [DEMO_ANCHOR_KEY]);
  const anchor = anchorRow ? new Date(String(anchorRow.value)) : now;
  const seq = base.n;

  // --- Entreprises et comptes ----------------------------------------------------------------
  type O = { id: string; userId: string; lat: number; lng: number; city: string; plan: string };
  const mkOrg = async (i: number, name: string, town: (typeof TOWNS)[number], sell: boolean, buy: boolean, plan: string, email: string, person: string, mode: "sell" | "buy") => {
    const [city, la, ln, cp] = town;
    const lat = la + (rng.next() - 0.5) * 0.03;
    const lng = ln + (rng.next() - 0.5) * 0.03;
    const org = await q.one<{ id: string }>(
      `insert into organizations(name, siret, naf_code, address, postal_code, city, lat, lng, can_sell, can_buy, plan, subscription_status,
         verification_status, stripe_onboarded, stripe_account_id, region_id, email, created_at)
       values ($1,$2,'25.11Z',$3,$4,$5,$6,$7,$8,$9,$10,$11,'verified',$8,$12,$13,$14, now() - interval '760 days') returning id`,
      [name, fakeSiret(9000 + seq + i), `${1 + (i % 50)} rue des Métiers, ${cp} ${city}`, cp, city, lat, lng, sell, buy, plan, plan === "essentiel" ? "none" : "active",
        sell ? `acct_simule_dl${i}` : null, region?.id ?? null, `contact.dl${i}@exemple.invalid`],
    );
    const user = await q.one<{ id: string }>("insert into users(email, password_hash, full_name, last_mode) values ($1,$2,$3,$4) returning id", [email, hash, person, mode]);
    await q.query("insert into memberships(user_id, organization_id, role) values ($1,$2,'owner')", [user!.id, org!.id]);
    return { id: org!.id, userId: user!.id, lat, lng, city, plan } satisfies O;
  };

  const connecte = await mkOrg(0, "Atelier Rhin Connecté (démo)", TOWNS[15], true, true, "connecte", "connecte@demo", "Compte Connecté (démo)", "buy");

  const flowsSpecs = LARGE_FLOWS;
  const sellers: O[] = [];
  for (let i = 0; i < 30; i++) {
    const spec = flowsSpecs[i]!;
    const town = TOWNS[i % TOWNS.length]!;
    sellers.push(await mkOrg(1 + i, `${SELL_KIND[spec.material]} ${town[0]} ${String.fromCharCode(65 + (i % 26))} (démo)`, town, true, i % 6 === 0, i % 5 === 0 ? "volume" : i % 11 === 3 ? "connecte" : "essentiel",
      `reseau.vendeur${String(i + 1).padStart(2, "0")}@demo`, `Vendeur ${i + 1} (démo)`, "sell"));
  }
  const buyers: O[] = [];
  for (let i = 0; i < 25; i++) {
    const town = TOWNS[(i * 5 + 3) % TOWNS.length]!;
    buyers.push(await mkOrg(40 + i, `${BUY_KIND[i % BUY_KIND.length]} ${town[0]} ${i + 1} (démo)`, town, false, true, i % 3 === 0 ? "connecte" : "essentiel",
      `reseau.acheteur${String(i + 1).padStart(2, "0")}@demo`, `Acheteur ${i + 1} (démo)`, "buy"));
  }

  // --- Flux et séries (24 mois) ----------------------------------------------------------------
  const ownerOf = (i: number) => (i === 5 || i === 29 ? connecte : i < 30 ? sellers[i]! : sellers[(i * 7) % 30]!);
  type F = { id: string; spec: SynthSpec; org: O };
  const flows: F[] = [];
  for (const [i, spec] of flowsSpecs.entries()) {
    const org = ownerOf(i);
    const f = await q.one<{ id: string }>(
      `insert into supply_flows(organization_id, material, spec_cluster, label, declared, lat, lng, reference_specs, demo)
       values ($1,$2,$3,$4,$5,$6,$7,$8,true) on conflict (organization_id, spec_cluster) do update set updated_at = now() returning id`,
      [org.id, spec.material, `demo|${spec.code}`, spec.label, spec.declared ? JSON.stringify(spec.declared) : null, org.lat, org.lng, JSON.stringify({ designation: spec.designation, nuance: spec.designation })],
    );
    // Date de création = début de l'historique (sinon chaque flux serait une « nouvelle source ») ; un seul flux récent.
    const recent = spec.material === "plastique" && !flows.some((x) => x.spec.material === "plastique");
    await q.query("update supply_flows set created_at = now() - ($2 || ' days')::interval where id = $1", [f!.id, String(recent ? 3 : spec.startWeeksAgo * 7)]);
    flows.push({ id: f!.id, spec, org });
    await upsertDemoObservations(f!.id, spec.code, anchor, now, q);
  }

  // --- Lots historiques et ventes (échantillon déterministe des dépôts) ------------------------
  const deposits: { f: F; week: string; qty: number }[] = [];
  for (const f of flows) for (const w of generateFlow(f.spec, anchor, now)) if (w.deposits > 0 && new Date(w.week).getTime() < now.getTime() - 14 * 86400_000) deposits.push({ f, week: w.week, qty: w.qty_kg / w.deposits });
  const keep = Math.min(1, HIST_TARGET / deposits.length);
  const hist = deposits.filter(() => rng.next() < keep);
  const buyerPool = [...buyers, connecte, ...buyers.slice(0, 10)];
  const ents = new Map<string, Awaited<ReturnType<typeof getEntitlements>>>();
  for (const o of [...sellers, connecte]) ents.set(o.id, await getEntitlements(o.id, q, now));

  type H = { reference: string; seller: string; title: string; material: string; form: string; grade: string; condition: string; kg: number; actual: number | null; ppt: number; total: number; city: string; lat: number; lng: number; status: string; published: string; expires: string };
  const histRows: (H & { buyer: string | null; days: number })[] = hist.map((d, n) => {
    const kg = Math.max(30, Math.round(d.qty / 10) * 10);
    const [lo, hi] = PRICE[d.f.spec.material] ?? [200, 400];
    const ppt = Math.round(between(lo, hi) / 5) * 5;
    const sold = rng.next() < 0.62;
    const publishedAt = new Date(new Date(d.week).getTime() + Math.floor(rng.next() * 5) * 86400_000);
    let b = pick(buyerPool);
    if (b.id === d.f.org.id) b = buyers[n % buyers.length]!;
    return {
      reference: `DEMO-H-${String(n + 1).padStart(5, "0")}`, seller: d.f.org.id, title: `${d.f.spec.label} — lot de démonstration`, material: d.f.spec.material,
      form: formOf(d.f.spec.label), grade: d.f.spec.designation, condition: rng.next() < 0.85 ? "chute_propre" : "legerement_oxyde", kg,
      actual: sold ? Math.round(kg * (0.94 + rng.next() * 0.1)) : null, ppt: ppt * 100, total: Math.round((kg / 1000) * ppt * 100), city: d.f.org.city,
      lat: d.f.org.lat, lng: d.f.org.lng, status: sold ? "cloture" : "expire", published: publishedAt.toISOString(), expires: isoDays(publishedAt, 60),
      buyer: sold ? b.id : null, days: 1 + Math.floor(rng.next() * 12),
    };
  });
  const inserted = await bulk(q, histRows, (json) => [
    `insert into lots(reference, seller_org_id, title, material, form, grade, condition, estimated_weight_kg, estimated_weight_min_kg, estimated_weight_max_kg,
       actual_weight_kg, price_per_t_cents, total_price_cents, pickup_city, lat, lng, status, legal_qualification, source, description, published_at, expires_at,
       created_at, hazard_declared_at)
     select r.reference, r.seller::uuid, r.title, r.material, r.form, r.grade, r.condition, r.kg, round(r.kg * 0.9), round(r.kg * 1.1), r.actual, r.ppt, r.total,
       r.city, r.lat, r.lng, r.status, 'a_confirmer', 'photo', 'Lot historique de démonstration (données fictives).', r.published::timestamptz, r.expires::timestamptz,
       r.published::timestamptz, r.published::timestamptz
     from jsonb_to_recordset($1::jsonb) r(reference text, seller text, title text, material text, form text, grade text, condition text, kg numeric, actual numeric,
       ppt bigint, total bigint, city text, lat float8, lng float8, status text, published text, expires text)
     returning id, reference`,
    [json],
  ]);
  const lotId = new Map(inserted.map((r) => [r.reference, r.id]));
  const flowOfRef = new Map(hist.map((d, n) => [`DEMO-H-${String(n + 1).padStart(5, "0")}`, d.f.id]));
  await bulk(q, [...lotId.entries()].map(([ref, id]) => ({ lot: id, flow: flowOfRef.get(ref) })), (json) => [
    "insert into flow_lots(flow_id, lot_id, confidence, confirmed) select r.flow::uuid, r.lot::uuid, 1, true from jsonb_to_recordset($1::jsonb) r(flow text, lot text) on conflict do nothing",
    [json],
  ], 1000);

  const txRows = histRows.filter((h) => h.buyer).map((h, n) => {
    const ent = ents.get(h.seller)!;
    const fees = computeFees(h.total, ent, 0);
    const bo = [...buyers, connecte].find((o) => o.id === h.buyer) ?? connecte;
    const created = isoDays(new Date(h.published), h.days);
    return {
      reference: `TX-DL-${String(n + 1).padStart(5, "0")}`, lot: lotId.get(h.reference), seller: h.seller, buyer: h.buyer, price: fees.lotPriceCents, bfee: fees.buyerFeeCents,
      com: fees.sellerCommissionCents, net: fees.sellerNetCents, rev: fees.platformRevenueCents, pfee: fees.paymentFeeCents, total: fees.buyerTotalCents, plan: ent.plan,
      dist: Math.round(haversineKm(h.lat, h.lng, bo.lat, bo.lng) * 10) / 10, created, received: isoDays(new Date(created), 2), auto: isoDays(new Date(created), 7), actual: h.actual,
    };
  });
  const txIds = await bulk(q, txRows, (json) => [
    `insert into transactions(reference, lot_id, seller_org_id, buyer_org_id, lot_price_cents, buyer_fee_cents, seller_commission_cents, seller_net_cents,
       platform_revenue_cents, payment_fee_cents, delivery_cost_cents, buyer_total_cents, seller_plan, logistics, status, payment_mode, distance_km,
       paid_at, received_at, released_at, auto_release_at, actual_weight_kg, created_at)
     select r.reference, r.lot::uuid, r.seller::uuid, r.buyer::uuid, r.price, r.bfee, r.com, r.net, r.rev, r.pfee, 0, r.total, r.plan, 'enlevement', 'libere', 'simule', r.dist,
       r.created::timestamptz, r.received::timestamptz, r.received::timestamptz, r.auto::timestamptz, r.actual, r.created::timestamptz
     from jsonb_to_recordset($1::jsonb) r(reference text, lot text, seller text, buyer text, price bigint, bfee bigint, com bigint, net bigint, rev bigint, pfee bigint,
       total bigint, plan text, dist numeric, created text, received text, auto text, actual numeric)
     returning id, seller_org_id, buyer_org_id, created_at::text`,
    [json],
  ]);
  const ratings = txIds.filter(() => rng.next() < 0.5).map((t) => ({ tx: t.id, rater: t.buyer_org_id, rated: t.seller_org_id, score: rng.next() < 0.12 ? 3 : rng.next() < 0.45 ? 4 : 5, at: t.created_at }));
  await bulk(q, ratings, (json) => [
    `insert into ratings(transaction_id, rater_org_id, rated_org_id, score, comment, created_at)
     select r.tx::uuid, r.rater::uuid, r.rated::uuid, r.score, 'Avis de démonstration.', r.at::timestamptz + interval '3 days' from jsonb_to_recordset($1::jsonb) r(tx text, rater text, rated text, score int, at text)`,
    [json],
  ]);

  // --- Lots en ligne : fiche complète, photos de démonstration, certificats FICTIFS ------------
  const seedPhoto = seedPhotoFactory(q);
  const active = flows.filter((f) => !["ponctuel", "declin"].includes(f.spec.profile));
  let online = 0;
  let certs = 0;
  for (let k = 0; k < ONLINE_LOTS; k++) {
    const f = active[k % active.length]!;
    const form = formOf(f.spec.label);
    const [lo, hi] = PRICE[f.spec.material] ?? [200, 400];
    const kg = Math.max(30, Math.round((f.spec.baseKg * between(0.6, 1.3)) / 10) * 10);
    const lot = await createLot(
      f.org.id,
      {
        material: f.spec.material, form, grade: f.spec.designation, title: `${f.spec.label} (démo)`, condition: k % 7 === 3 ? "neuf_non_utilise" : "chute_propre",
        dimensions: "Voir la fiche technique", packaging: "Palette ou caisse, selon la fiche", description: "Lot de démonstration (données fictives), issu d'une source régulière.",
        estimated_weight_kg: kg, estimated_weight_min_kg: Math.round(kg * 0.9), estimated_weight_max_kg: Math.round(kg * 1.1), price_per_t_eur: Math.round(between(lo, hi) / 5) * 5,
        legal_qualification: "a_confirmer", publish: false,
      },
      { source: k % 5 === 1 ? "excel" : k % 9 === 2 ? "api" : "photo", userId: f.org.userId, seedPhotos: [await seedPhoto(f.spec.material, form, k % 2), await seedPhoto(f.spec.material, form, (k + 1) % 2)] },
      q,
    );
    const r = () => rng.next();
    const level = (k % 3 === 0 ? 2 : 1) as 1 | 2;
    const { specs, provenance } = demoSpecs({ id: lot.id, material: f.spec.material, form, grade: f.spec.designation, condition: lot.condition, status: "publie", seller_org_id: f.org.id, estimated_weight_kg: String(kg) }, level, r);
    if (level === 2 && ["acier", "inox"].includes(f.spec.material) && certs < 8) {
      const key = await putFile(`docs/${f.org.id}`, await demoCertificatePdf(f.spec.designation, `DEMO-${1000 + k}`), "pdf", "application/pdf", q);
      await q.query(
        `insert into lot_documents(lot_id, organization_id, kind, storage_path, filename, mime, size_bytes, justifies, confirmed, demo)
         values ($1,$2,'certificat_3_1',$3,'certificat-3-1-DEMONSTRATION.pdf','application/pdf',0,$4,true,true)`,
        [lot.id, f.org.id, key, ["nuance"]],
      );
      certs++;
    }
    await saveLotSpecs(lot.id, { specs, provenance }, { enforceRequired: false }, q);
    await q.query("update lots set hazard_declared_at = now() where id = $1", [lot.id]);
    await q.query("insert into flow_lots(flow_id, lot_id, confidence, confirmed) values ($1,$2,1,true) on conflict do nothing", [f.id, lot.id]);
    await publishLot(lot.id, q, { enforce: false });
    const age = Math.floor(rng.next() * 25);
    await q.query(
      `update lots set published_at = now() - ($2 || ' days')::interval, created_at = now() - ($2 || ' days')::interval, expires_at = now() + ((60 - $2::int) || ' days')::interval where id = $1`,
      [lot.id, String(age)],
    );
    online++;
  }

  // --- Besoins (6 contrastés pour connecte@demo) et sources suivies ----------------------------
  const byMat = (m: string, profiles?: SynthSpec["profile"][]) => flows.filter((f) => f.spec.material === m && (!profiles || profiles.includes(f.spec.profile)));
  // Offre mensuelle récente (26 dernières semaines générées) × part captable prudente par défaut (0,5).
  const recentMonthly = new Map(flows.map((f) => {
    const w = generateFlow(f.spec, anchor, now).slice(-26);
    return [f.id, (w.reduce((a, x) => a + x.qty_kg, 0) / 26) * 4.33];
  }));
  const monthly = (fs: F[]) => 0.5 * fs.reduce((a, f) => a + (recentMonthly.get(f.id) ?? 0), 0);
  const needDefs: { org: O; name: string; material: string; links: F[]; factor: number; reaction?: number; share?: number }[] = [];
  const acierReg = byMat("acier", ["hebdomadaire", "bimensuel"]).slice(0, 4);
  needDefs.push({ org: connecte, name: "Acier courant pour la production (bien couvert)", material: "acier", links: acierReg, factor: 0.5 });
  needDefs.push({ org: connecte, name: "Inox pour les cuves (à surveiller)", material: "inox", links: byMat("inox").slice(0, 3), factor: 0.95 });
  needDefs.push({ org: connecte, name: "Cuivre pour le bobinage (non couvert)", material: "cuivre_laiton", links: byMat("cuivre_laiton").slice(0, 1), factor: 3 });
  needDefs.push({ org: connecte, name: "Bois pour l'été (source saisonnière)", material: "bois", links: [...byMat("bois", ["saisonnier"]), ...byMat("bois", ["mensuel"])].slice(0, 3), factor: 0.8 });
  needDefs.push({ org: connecte, name: "Aluminium 5754 (une source dominante)", material: "aluminium", links: byMat("aluminium").slice(0, 2), factor: 0.6, share: 0.9 });
  needDefs.push({ org: connecte, name: "Plaques plastique (nouveau besoin, aucune source choisie)", material: "plastique", links: [], factor: 1 });
  const mats = ["acier", "bois", "aluminium", "inox", "plastique", "acier", "bois", "cuivre_laiton", "aluminium", "acier", "plastique", "bois"];
  const cBuyers = buyers.filter((b) => b.plan === "connecte");
  mats.forEach((m, i) => {
    const pool = byMat(m);
    const links = pool.slice(i % 2, (i % 2) + 2 + (i % 3));
    needDefs.push({ org: cBuyers[i % cBuyers.length]!, name: `Besoin ${m.replace("_", " et ")} n° ${i + 1} (démo)`, material: m, links, factor: [0.4, 0.8, 1.3][i % 3]! });
  });
  for (const n of needDefs) {
    const qty = Math.max(100, Math.round((monthly(n.links.length ? n.links : byMat(n.material)) * n.factor) / 50) * 50);
    const need = await q.one<{ id: string }>(
      `insert into supply_needs(organization_id, name, material, qty_kg_per_period, period_weeks, reaction_days, tolerance_pct, radius_km, capturable_share)
       values ($1,$2,$3,$4,4,$5,10,80,$6) returning id`,
      [n.org.id, n.name, n.material, qty, n.reaction ?? 10, n.share ?? 0.5],
    );
    for (const f of n.links) await q.query("insert into need_flow_links(need_id, flow_id) values ($1,$2) on conflict do nothing", [need!.id, f.id]);
  }
  for (const f of flows.filter((x) => x.spec.material === "plastique").slice(0, 2))
    await q.query("insert into flow_follows(flow_id, organization_id) values ($1,$2) on conflict do nothing", [f.id, connecte.id]);
  for (const [i, b] of buyers.entries()) await q.query("insert into flow_follows(flow_id, organization_id) values ($1,$2) on conflict do nothing", [flows[(i * 5) % flows.length]!.id, b.id]);

  // --- Modèle, prévisions, couvertures, alertes -------------------------------------------------
  let model: string | null = null;
  if (await mlEnabled(q)) model = (await trainAndRegister(now, q))?.version ?? null;
  await forecastAll(now, q);
  const needs = await q.query<NeedRow>("select * from supply_needs where organization_id = any($1::uuid[]) and active", [[connecte.id, ...cBuyers.map((b) => b.id)]]);
  for (const n of needs) await saveCoverageRun(n.id, await computeCoverage(n, null, q, now), q);
  // Flux réels du jeu de base : datés de leur premier dépôt (pas de fausse « nouvelle source »).
  await q.query(
    `update supply_flows f set created_at = x.first from (select fl.flow_id, min(l.published_at) first from flow_lots fl join lots l on l.id = fl.lot_id group by 1) x
     where x.flow_id = f.id and not f.demo and x.first < f.created_at`,
  );
  const alerts = await supplyAlerts(now, q);

  // Les publications ont déclenché des alertes « nouveau lot » : on ne garde que les plus récentes.
  await q.query(
    `delete from notifications where created_at >= $1::timestamptz and kind = 'alert.match'
       and id not in (select id from notifications where created_at >= $1::timestamptz and kind = 'alert.match' order by created_at desc limit 8)`,
    [tStart],
  );
  await q.query("delete from email_outbox where created_at >= $1::timestamptz", [tStart]);
  await q.query(
    `insert into settings(key, value, description) values ($1, $2, 'Version du jeu de démonstration étendu (chantier O)')
     on conflict (key) do update set value = excluded.value, updated_at = now()`,
    [DEMO_LARGE_MARKER, JSON.stringify(VERSION)],
  );
  return { sellers: sellers.length + 1, buyers: buyers.length + 1, flows: flows.length, historicalLots: inserted.length, transactions: txIds.length, onlineLots: online, needs: needDefs.length, alerts, model, ms: Date.now() - t0 };
}

function fakeSiret(n: number) {
  const base = `00000${String(n).padStart(8, "0")}`;
  for (let k = 0; k < 10; k++) {
    const s = base + k;
    let sum = 0;
    for (let i = 0; i < 14; i++) {
      let d = Number(s[13 - i]);
      if (i % 2 === 1) {
        d *= 2;
        if (d > 9) d -= 9;
      }
      sum += d;
    }
    if (sum % 10 === 0) return s;
  }
  return base + "0";
}
