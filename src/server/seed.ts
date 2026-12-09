import type { Db, Queryable } from "./db";
import bcrypt from "bcryptjs";
import { DEFAULT_SETTINGS } from "./settings";
import { getEntitlements } from "./entitlements";
import { LEGAL_TEXTS } from "./legal-texts";
import { createLot } from "./lots";
import { seedPhotoFactory } from "./seed-photos";
import { generateTransactionDocuments } from "./documents";
import { generateImpactCertificate } from "./impact-service";
import { computeFees } from "@/lib/pricing";
import { haversineKm } from "@/lib/geo";
import type { Org } from "./auth";

/**
 * Données de démonstration — Alsace. Entreprises 100 % FICTIVES (noms inventés, SIRET fictifs commençant par 00000).
 * Comptes : vendeur@demo / acheteur@demo / mixte@demo / admin@demo — mot de passe : demo1234 (démo uniquement, jamais en production).
 */

export const DEMO_PASSWORD = "demo1234";

const CITIES: Record<string, [number, number, string]> = {
  Strasbourg: [48.5734, 7.7521, "67000"],
  Mulhouse: [47.7508, 7.3359, "68100"],
  Colmar: [48.0794, 7.3585, "68000"],
  Haguenau: [48.8156, 7.7906, "67500"],
  Sélestat: [48.2594, 7.4542, "67600"],
  Saverne: [48.7414, 7.3622, "67700"],
  Obernai: [48.4622, 7.4817, "67210"],
  Molsheim: [48.5417, 7.4922, "67120"],
  Illkirch: [48.5297, 7.7147, "67400"],
  Schiltigheim: [48.6056, 7.75, "67300"],
  Guebwiller: [47.9097, 7.2106, "68500"],
  "Saint-Louis": [47.59, 7.56, "68300"],
  Wissembourg: [49.0375, 7.9458, "67160"],
  Bischwiller: [48.7667, 7.8569, "67240"],
  Thann: [47.8078, 7.1036, "68800"],
  Erstein: [48.4228, 7.6625, "67150"],
  Brumath: [48.7333, 7.7097, "67170"],
  Rixheim: [47.75, 7.4, "68170"],
};

function fakeSiret(n: number) {
  const base = `00000${String(n).padStart(8, "0")}`; // 13 chiffres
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

// Pseudo-aléatoire déterministe (seed rejouable)
let rngState = 42;
const rnd = () => {
  rngState = (rngState * 1664525 + 1013904223) % 4294967296;
  return rngState / 4294967296;
};
const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];

interface SeedOrg {
  name: string;
  city: keyof typeof CITIES;
  street: string;
  naf: string;
  sell: boolean;
  buy: boolean;
  plan?: "essentiel" | "volume" | "connecte";
}

const ORGS: SeedOrg[] = [
  // Vendeurs (dont le compte de démo en premier)
  { name: "Métallerie Kléber (démo)", city: "Strasbourg", street: "12 rue de l'Industrie", naf: "25.11Z", sell: true, buy: false },
  { name: "Alu Fenêtres du Ried (fictive)", city: "Sélestat", street: "4 rue des Artisans", naf: "25.12Z", sell: true, buy: false },
  { name: "Mécanique de Précision Ill (fictive)", city: "Illkirch", street: "8 rue du Rhin", naf: "25.62B", sell: true, buy: false, plan: "volume" },
  { name: "Menuiserie des Vosges du Nord (fictive)", city: "Saverne", street: "21 route de Paris", naf: "16.23Z", sell: true, buy: false },
  { name: "Plasturgie Haut-Rhin (fictive)", city: "Mulhouse", street: "55 rue de la Mer Rouge", naf: "22.29A", sell: true, buy: false, plan: "connecte" },
  { name: "Chaudronnerie du Kochersberg (fictive)", city: "Brumath", street: "3 rue de la Gare", naf: "25.29Z", sell: true, buy: false },
  { name: "Tôlerie Obernai (fictive)", city: "Obernai", street: "17 rue du Général Leclerc", naf: "25.11Z", sell: true, buy: false },
  { name: "Ébénisterie Colmarienne (fictive)", city: "Colmar", street: "9 rue Vauban", naf: "31.09B", sell: true, buy: false },
  { name: "Serrurerie Bischwiller (fictive)", city: "Bischwiller", street: "2 rue des Pêcheurs", naf: "25.12Z", sell: true, buy: false },
  { name: "Usinage Molsheim (fictive)", city: "Molsheim", street: "30 route Industrielle", naf: "25.62A", sell: true, buy: false, plan: "volume" },
  { name: "Emballages Guebwiller (fictive)", city: "Guebwiller", street: "14 rue Théodore Deck", naf: "17.21A", sell: true, buy: false },
  { name: "Charpente Erstein (fictive)", city: "Erstein", street: "6 rue du Moulin", naf: "16.23Z", sell: true, buy: false },
  // Mixtes (vendent et achètent)
  { name: "Atelier Métal Thann (fictive)", city: "Thann", street: "11 rue de la Thur", naf: "25.11Z", sell: true, buy: true },
  { name: "Inox Saint-Louis (fictive)", city: "Saint-Louis", street: "40 rue de Mulhouse", naf: "25.99B", sell: true, buy: true },
  { name: "Agencement Schiltigheim (fictive)", city: "Schiltigheim", street: "7 route de Bischwiller", naf: "43.32A", sell: true, buy: true },
  // Acheteurs (dont le compte de démo en premier — Haguenau, ~30 km du vendeur démo)
  { name: "Atelier Fabrik'Est (démo)", city: "Haguenau", street: "18 rue de la Redoute", naf: "33.12Z", sell: false, buy: true },
  { name: "Fablab Strasbourg Neudorf (fictif)", city: "Strasbourg", street: "5 rue du Jura", naf: "85.59B", sell: false, buy: true },
  { name: "Lycée technique Colmar — atelier (fictif)", city: "Colmar", street: "1 rue des Écoles", naf: "85.32Z", sell: false, buy: true },
  { name: "Ferronnerie d'art Wissembourg (fictive)", city: "Wissembourg", street: "9 rue Nationale", naf: "25.99B", sell: false, buy: true },
  { name: "Mobilier Urbain Rixheim (fictive)", city: "Rixheim", street: "22 rue de l'Ile Napoléon", naf: "31.01Z", sell: false, buy: true },
  { name: "Constructions Métalliques Erstein (fictive)", city: "Erstein", street: "45 route de Strasbourg", naf: "25.11Z", sell: false, buy: true },
  { name: "Atelier Vélo Cargo Mulhouse (fictif)", city: "Mulhouse", street: "3 rue de Bâle", naf: "30.92Z", sell: false, buy: true },
  { name: "Menuiserie Solidaire Sélestat (fictive)", city: "Sélestat", street: "10 rue de la Paix", naf: "16.23Z", sell: false, buy: true },
  { name: "Serres et Abris Molsheim (fictive)", city: "Molsheim", street: "2 rue du Maréchal Foch", naf: "25.11Z", sell: false, buy: true },
  { name: "Maquettes Industrielles Illkirch (fictive)", city: "Illkirch", street: "16 rue Vauban", naf: "32.99Z", sell: false, buy: true },
  { name: "Atelier Remorques Brumath (fictif)", city: "Brumath", street: "28 rue du Général de Gaulle", naf: "29.20Z", sell: false, buy: true },
  { name: "Signalétique Saverne (fictive)", city: "Saverne", street: "12 Grand'Rue", naf: "32.99Z", sell: false, buy: true },
  // Compte de démo mixte (index 27) : vend de l'acier, achète du bois
  { name: "Menuiserie-Serrurerie du Ried (démo)", city: "Sélestat", street: "7 rue de l'Ill", naf: "25.12Z", sell: true, buy: true },
];

const LOT_TEMPLATES: { material: string; form: string; grade?: string; minKg: number; maxKg: number; price?: number; packaging: string }[] = [
  { material: "acier", form: "profilé", grade: "S235", minKg: 300, maxKg: 4000, packaging: "Palette filmée, matière triée et propre" },
  { material: "acier", form: "tôle", grade: "S355", minKg: 200, maxKg: 3000, packaging: "Chutes de tôle en rack" },
  { material: "acier", form: "tube", grade: "S235", minKg: 150, maxKg: 1500, packaging: "Fagots cerclés" },
  { material: "acier", form: "barre", grade: "C45", minKg: 100, maxKg: 1200, packaging: "Caisse métallique" },
  { material: "inox", form: "tôle", grade: "304L", minKg: 80, maxKg: 800, price: 900, packaging: "Palette, chutes calibrées" },
  { material: "aluminium", form: "profilé", grade: "6060", minKg: 100, maxKg: 900, price: 1100, packaging: "Profilés de menuiserie, longueurs 0,5–2 m" },
  { material: "bois", form: "panneau", grade: "Chêne", minKg: 200, maxKg: 2000, price: 180, packaging: "Panneaux empilés sur palette" },
  { material: "bois", form: "palette", grade: "Hêtre", minKg: 300, maxKg: 2500, price: 120, packaging: "Chutes de débit, sections 40×40 à 80×80" },
  { material: "plastique", form: "plaque", grade: "PEHD", minKg: 100, maxKg: 1000, price: 350, packaging: "Plaques sur palette, propres" },
  { material: "plastique", form: "granulés", grade: "PP", minKg: 200, maxKg: 1500, price: 400, packaging: "Big-bag, surstock non utilisé" },
  { material: "cuivre_laiton", form: "barre", grade: "CuZn39Pb3", minKg: 50, maxKg: 300, price: 3500, packaging: "Bacs gerbables" },
  { material: "acier", form: "surstock", grade: "DC01", minKg: 500, maxKg: 5000, packaging: "Bobines de surstock, neuves non utilisées" },
];

export async function seed(db: Db | Queryable) {
  const q = db as Queryable;
  // Référentiels
  for (const [key, v] of Object.entries(DEFAULT_SETTINGS))
    await q.query("insert into settings(key, value, description) values ($1,$2,$3) on conflict (key) do nothing", [key, JSON.stringify(v.value), v.description]);
  await q.query(`insert into plans(code, label, entry_door, monthly_price_cents, setup_fee_cents, seller_commission_rate, rse_level) values
    ('essentiel','Essentiel','Photo / QR code',0,0,0.06,'simple'),
    ('volume','Volume','Import Excel / CSV',15900,0,0,'complet'),
    ('connecte','Connecté','Connecteur ERP/MES (API)',29900,150000,0,'complet') on conflict (code) do nothing`);
  const mats = [
    ["acier", "Acier"],
    ["aluminium", "Aluminium"],
    ["inox", "Inox"],
    ["cuivre_laiton", "Cuivre / laiton"],
    ["bois", "Bois"],
    ["plastique", "Plastique"],
    ["autre", "Autre"],
  ];
  for (const [code, label] of mats) {
    await q.query("insert into materials(code, label) values ($1,$2) on conflict do nothing", [code, label]);
    await q.query("insert into emission_factors(material, factor_kgco2e_per_t, source, status) values ($1, null, 'Base Empreinte ADEME — à renseigner', 'a_valider') on conflict do nothing", [code]);
  }
  const src = "Cahier des charges La Bonne Chute (valeurs de départ, à valider auprès des usines)";
  await q.query(
    `insert into reference_prices(material, form, new_price_min_eur_t, new_price_max_eur_t, recycler_price_min_eur_t, recycler_price_max_eur_t, warning, source, source_date, status) values
     ('acier', null, 750, 1000, 110, 190, null, $1, current_date, 'a_valider'),
     ('aluminium', null, null, null, null, null, 'Pour l''aluminium, le recycleur paie déjà près de 80 % du cours pour des profilés propres : l''avantage de la revente est faible.', $1, current_date, 'a_valider'),
     ('bois', null, null, null, -250, -150, 'Bois : l''usine paie souvent 150 à 250 €/t pour évacuer. Prix du neuf à renseigner.', $1, current_date, 'a_valider'),
     ('plastique', null, null, null, -250, -150, 'Plastique : l''usine paie souvent 150 à 250 €/t pour évacuer. Prix du neuf à renseigner.', $1, current_date, 'a_valider'),
     ('inox', null, null, null, null, null, null, 'À compléter', null, 'a_valider'),
     ('cuivre_laiton', null, null, null, null, null, null, 'À compléter', null, 'a_valider'),
     ('autre', null, null, null, null, null, null, 'À compléter', null, 'a_valider')`,
    [src],
  );
  for (const t of LEGAL_TEXTS) await q.query("insert into legal_texts(slug, title, body) values ($1,$2,$3) on conflict do nothing", [t.slug, t.title, t.body]);
  const region = (await q.query<{ id: string }>("insert into regions(name, slug, center_lat, center_lng, radius_km) values ('Alsace','alsace',48.3,7.5,110) returning id"))[0];
  await q.query("insert into partner_carriers(region_id, name, provider, price_per_km_cents, base_price_cents) values ($1,'Transports Démo Rhin (fictif)','demo',140,3900),($1,'Messagerie Démo Alsace (fictive)','demo',170,2900)", [region.id]);

  // Utilisateurs & organisations
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const admin = (await q.query<{ id: string }>("insert into users(email, password_hash, full_name, is_admin) values ('admin@demo',$1,'Équipe La Bonne Chute',true) returning id", [hash]))[0];
  const orgIds: string[] = [];
  for (const [i, o] of ORGS.entries()) {
    const [lat, lng, cp] = CITIES[o.city];
    // Légère dispersion autour du centre-ville (zones d'activité)
    const jitter = () => (rnd() - 0.5) * 0.03;
    const plan = o.plan ?? "essentiel";
    const r = await q.query<{ id: string }>(
      `insert into organizations(name, siret, naf_code, address, postal_code, city, lat, lng, can_sell, can_buy, plan, subscription_status,
        verification_status, stripe_onboarded, stripe_account_id, region_id, qr_token, email, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18, now() - ($19 || ' days')::interval) returning id`,
      [
        o.name,
        fakeSiret(1000 + i),
        o.naf,
        `${o.street}, ${cp} ${o.city}`,
        cp,
        o.city,
        i === 0 ? lat : lat + jitter(),
        i === 0 ? lng : lng + jitter(),
        o.sell,
        o.buy,
        plan,
        plan === "essentiel" ? "none" : "active",
        i % 9 === 4 ? "pending" : "verified",
        o.sell,
        o.sell ? `acct_simule_${i}` : null,
        region.id,
        `qr_${i}_${Math.floor(rnd() * 1e9).toString(36)}`,
        `contact${i}@exemple.invalid`,
        String(30 + Math.floor(rnd() * 200)),
      ],
    );
    orgIds.push(r[0].id);
  }
  const demoSeller = orgIds[0];
  const demoBuyer = orgIds[15];
  const demoMixed = orgIds[27];
  const users: [string, string, string, "sell" | "buy"][] = [
    ["vendeur@demo", "Camille Vendeur (démo)", demoSeller, "sell"],
    ["acheteur@demo", "Alex Acheteur (démo)", demoBuyer, "buy"],
    ["mixte@demo", "Sacha Mixte (démo)", demoMixed, "sell"],
  ];
  for (const [email, name, org, mode] of users) {
    const u = await q.query<{ id: string }>("insert into users(email, password_hash, full_name, consent_ai_logging, last_mode) values ($1,$2,$3,true,$4) returning id", [email, hash, name, mode]);
    await q.query("insert into memberships(user_id, organization_id, role) values ($1,$2,'owner')", [u[0].id, org]);
  }
  // Un compte par autre organisation (fictif, même mot de passe de démo)
  for (const [i, id] of orgIds.entries()) {
    if (id === demoSeller || id === demoBuyer || id === demoMixed) continue;
    const u = await q.query<{ id: string }>("insert into users(email, password_hash, full_name) values ($1,$2,$3) returning id", [`org${i}@demo`, hash, `Utilisateur ${i} (fictif)`]);
    await q.query("insert into memberships(user_id, organization_id, role) values ($1,$2,'owner')", [u[0].id, id]);
  }

  // Alertes acheteurs
  const buyers = ORGS.map((o, i) => ({ ...o, id: orgIds[i] })).filter((o) => o.buy);
  for (const b of buyers) {
    const [lat, lng] = CITIES[b.city];
    const wanted = b.id === demoBuyer ? ["acier", "inox", "bois"] : b.id === demoMixed ? ["bois"] : [pick(["acier", "bois", "plastique", "aluminium"]), "acier"];
    for (const m of new Set(wanted))
      await q.query("insert into buyer_alerts(organization_id, material, lat, lng, radius_km, frequency) values ($1,$2,$3,$4,50,$5)", [
        b.id,
        m,
        lat,
        lng,
        b.id === demoBuyer ? "immediate" : pick(["immediate", "daily"]),
      ]);
  }

  // Lots (~40) — photos de démonstration (illustrations générées ou photos CC0 de seed/photos)
  const seedPhoto = seedPhotoFactory(q);
  const sellers = ORGS.map((o, i) => ({ ...o, id: orgIds[i] })).filter((o) => o.sell);
  const lotIds: { id: string; seller: string }[] = [];
  for (let k = 0; k < 42; k++) {
    const seller = k < 5 ? sellers[0] : sellers[k % sellers.length];
    // Majorité d'acier, puis bois/plastique/surstocks, un peu d'alu
    const t = k % 3 === 0 ? LOT_TEMPLATES[0] : k % 7 === 0 ? LOT_TEMPLATES[5] : pick(LOT_TEMPLATES);
    const kg = Math.round((t.minKg + rnd() * (t.maxKg - t.minKg)) / 10) * 10;
    const status = k === 3 ? "brouillon" : k === 7 ? "expire" : "publie";
    const lot = await createLot(
      seller.id,
      {
        material: t.material,
        form: t.form,
        grade: t.grade,
        condition: t.form === "surstock" ? "neuf_non_utilise" : pick(["chute_propre", "chute_propre", "legerement_oxyde"]),
        dimensions: t.material === "bois" ? "Longueurs 0,4 à 1,8 m" : "Longueurs 0,5 à 3 m",
        packaging: t.packaging,
        description: "Chutes issues de notre production courante. Visible sur rendez-vous, chargement au chariot élévateur possible.",
        estimated_weight_kg: kg,
        estimated_weight_min_kg: Math.round(kg * 0.85),
        estimated_weight_max_kg: Math.round(kg * 1.15),
        price_per_t_eur: t.price ?? (rnd() < 0.5 ? null : 380 + Math.round(rnd() * 120)),
        legal_qualification: pick(["a_confirmer", "a_confirmer", "dechet", "sous_produit"]),
        publish: status !== "brouillon",
      },
      {
        source: k % 5 === 1 ? "excel" : k % 11 === 2 ? "api" : "photo",
        userId: admin.id,
        seedPhotos: await Promise.all(Array.from({ length: 1 + (k % 2) }, (_, v) => seedPhoto(t.material, t.form, (k + v) % 2))),
      },
      q,
    );
    if (status === "expire") await q.query("update lots set status = 'expire', expires_at = now() - interval '2 days' where id = $1", [lot.id]);
    // Ancienneté variée
    await q.query("update lots set published_at = now() - ($2 || ' days')::interval, created_at = now() - ($2 || ' days')::interval where id = $1 and published_at is not null", [
      lot.id,
      String(Math.floor(rnd() * 25)),
    ]);
    lotIds.push({ id: lot.id, seller: seller.id });
  }

  // Transactions (~10) à différents stades
  const stages = ["libere", "libere", "libere", "libere", "a_retirer", "a_retirer", "livre", "litige", "litige", "en_attente_paiement", "libere"] as const;
  const usable = lotIds.filter((_, i) => i !== 3 && i !== 7);
  const txIds: { id: string; stage: string; buyer: string; seller: string }[] = [];
  for (const [i, stage] of stages.entries()) {
    const l = i < 3 ? usable[i] : usable[i + 5];
    // L'acheteur démo a un achat à chaque statut (payé/à retirer, livré, litige, en attente de paiement).
    const forDemo = i < 3 || i === 4 || i === 6 || i === 7 || i === 9;
    const other = buyers[(i * 3) % buyers.length].id;
    const buyer = forDemo || other === l.seller ? demoBuyer : other;
    const lot = (await q.query<{ total_price_cents: string; lat: number; lng: number; estimated_weight_kg: string; seller_org_id: string }>("select * from lots where id = $1", [l.id]))[0];
    const buyerOrg = (await q.query<{ lat: number; lng: number }>("select lat, lng from organizations where id = $1", [buyer]))[0];
    const ent = await getEntitlements(l.seller, q);
    const plan = ent.plan;
    const logistics = stage === "livre" || i === 2 ? "livraison" : "enlevement";
    const delivery = logistics === "livraison" ? 9800 : 0;
    const fees = computeFees(Number(lot.total_price_cents), ent, delivery);
    const daysAgo = 3 + i * 4;
    const paid = stage !== "en_attente_paiement";
    const actual = stage === "libere" ? Math.round(Number(lot.estimated_weight_kg) * (0.92 + rnd() * 0.12)) : null;
    const tx = (
      await q.query<{ id: string }>(
        `insert into transactions(reference, lot_id, seller_org_id, buyer_org_id, lot_price_cents, buyer_fee_cents, seller_commission_cents, seller_net_cents,
          platform_revenue_cents, payment_fee_cents, delivery_cost_cents, buyer_total_cents, seller_plan, logistics, status, payment_mode, distance_km,
          paid_at, received_at, released_at, auto_release_at, actual_weight_kg, pickup_slot, created_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'simule',$16,
          case when $17 then now() - ($18 || ' days')::interval end,
          case when $15 = 'libere' then now() - ($18 || ' days')::interval + interval '2 days' end,
          case when $15 = 'libere' then now() - ($18 || ' days')::interval + interval '2 days' end,
          case when $17 then now() - ($18 || ' days')::interval + interval '7 days' end, $19,
          case when $14 = 'enlevement' then now() + interval '2 days' end, now() - ($18 || ' days')::interval) returning id`,
        [
          `TX-DEMO-${String(i + 1).padStart(3, "0")}`,
          l.id,
          l.seller,
          buyer,
          fees.lotPriceCents,
          fees.buyerFeeCents,
          fees.sellerCommissionCents,
          fees.sellerNetCents,
          fees.platformRevenueCents,
          fees.paymentFeeCents,
          fees.deliveryCostCents,
          fees.buyerTotalCents,
          plan,
          logistics,
          stage,
          haversineKm(lot.lat, lot.lng, buyerOrg.lat, buyerOrg.lng),
          paid,
          String(daysAgo),
          actual,
        ],
      )
    )[0];
    const lotStatus = { libere: "cloture", a_retirer: "a_retirer", livre: "livre", litige: "litige", en_attente_paiement: "reserve" }[stage];
    await q.query("update lots set status = $2, actual_weight_kg = $3 where id = $1", [l.id, lotStatus, actual]);
    if (logistics === "livraison")
      await q.query("insert into shipments(transaction_id, carrier_name, cost_cents, tracking_ref, status) values ($1,'Transports Démo Rhin (fictif)',$2,$3,$4)", [
        tx.id,
        delivery,
        `DEMO-${i}`,
        stage === "livre" || stage === "libere" ? "livre" : "reserve",
      ]);
    if (paid) await generateTransactionDocuments(tx.id, q);
    txIds.push({ id: tx.id, stage, buyer, seller: l.seller });
  }

  // Litiges
  const disputes = txIds.filter((t) => t.stage === "litige");
  await q.query("insert into disputes(transaction_id, opened_by_org_id, reason, status) values ($1,$2,$3,'ouvert')", [
    disputes[0].id,
    disputes[0].buyer,
    "Poids réel inférieur de 20 % à l'annonce (pesée : voir photo du ticket).",
  ]);
  await q.query("insert into disputes(transaction_id, opened_by_org_id, reason, status) values ($1,$2,$3,'en_arbitrage')", [
    disputes[1].id,
    disputes[1].buyer,
    "Une partie de la matière est souillée (huile de coupe) alors que l'annonce indiquait « chute propre ».",
  ]);

  // Avis
  for (const t of txIds.filter((x) => x.stage === "libere")) {
    await q.query("insert into ratings(transaction_id, rater_org_id, rated_org_id, score, comment) values ($1,$2,$3,$4,$5)", [t.id, t.buyer, t.seller, 4 + Math.round(rnd()), "Matière conforme, enlèvement facile."]);
    await q.query("insert into ratings(transaction_id, rater_org_id, rated_org_id, score, comment) values ($1,$2,$3,5,$4)", [t.id, t.seller, t.buyer, "Acheteur ponctuel."]);
  }

  // Messages
  const firstPublished = (await q.query<{ id: string; seller_org_id: string }>("select id, seller_org_id from lots where seller_org_id = $1 and status = 'publie' limit 1", [demoSeller]))[0];
  if (firstPublished) {
    await q.query("insert into messages(lot_id, thread_buyer_org_id, sender_org_id, body) values ($1,$2,$2,$3)", [firstPublished.id, demoBuyer, "Bonjour, les profilés sont-ils droits ? Longueur maximale ?"]);
    await q.query("insert into messages(lot_id, thread_buyer_org_id, sender_org_id, body) values ($1,$2,$3,$4)", [firstPublished.id, demoBuyer, demoSeller, "Bonjour, oui, tous droits, jusqu'à 3 m. Chargement au chariot possible."]);
  }

  // Historique sur 12 mois (ventes clôturées) : alimente les courbes des tableaux de bord et la page Impact.
  const histTx = async (sellerId: string, buyerId: string, t: (typeof LOT_TEMPLATES)[number], monthsAgo: number, n: number) => {
    const kg = Math.round((t.minKg + rnd() * (t.maxKg - t.minKg) * 0.6) / 10) * 10;
    const lot = await createLot(
      sellerId,
      {
        material: t.material,
        form: t.form,
        grade: t.grade,
        condition: "chute_propre",
        dimensions: t.material === "bois" ? "Longueurs 0,4 à 1,8 m" : "Longueurs 0,5 à 3 m",
        packaging: t.packaging,
        description: "Lot historique (démonstration).",
        estimated_weight_kg: kg,
        estimated_weight_min_kg: Math.round(kg * 0.9),
        estimated_weight_max_kg: Math.round(kg * 1.1),
        price_per_t_eur: t.price ?? 400 + Math.round(rnd() * 80),
        legal_qualification: "a_confirmer",
        publish: true,
      },
      { source: "photo", userId: admin.id, seedPhotos: [await seedPhoto(t.material, t.form, 0)] },
      q,
    );
    // Lot déjà vendu : on retire les alertes « nouveau lot » qu'il a déclenchées.
    await q.query("delete from notifications where link like $1", [`%${lot.id}%`]);
    const l = (await q.query<{ total_price_cents: string; lat: number; lng: number }>("select total_price_cents, lat, lng from lots where id = $1", [lot.id]))[0];
    const bo = (await q.query<{ lat: number; lng: number }>("select lat, lng from organizations where id = $1", [buyerId]))[0];
    // Historique : ventes réalisées sous Essentiel (taux de la grille, pas de valeur codée en dur).
    const grid = await getEntitlements({ plan: "essentiel" }, q);
    const fees = computeFees(Number(l.total_price_cents), grid, 0);
    const actual = Math.round(kg * (0.94 + rnd() * 0.1));
    const days = monthsAgo * 30 + 3 + Math.floor(rnd() * 20);
    await q.query(
      `insert into transactions(reference, lot_id, seller_org_id, buyer_org_id, lot_price_cents, buyer_fee_cents, seller_commission_cents, seller_net_cents,
        platform_revenue_cents, payment_fee_cents, delivery_cost_cents, buyer_total_cents, seller_plan, logistics, status, payment_mode, distance_km,
        paid_at, received_at, released_at, auto_release_at, actual_weight_kg, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,0,$11,'essentiel','enlevement','libere','simule',$12,
        now() - ($13 || ' days')::interval, now() - ($13 || ' days')::interval + interval '2 days', now() - ($13 || ' days')::interval + interval '2 days',
        now() - ($13 || ' days')::interval + interval '7 days', $14, now() - ($13 || ' days')::interval)`,
      [`TX-HIST-${String(n).padStart(3, "0")}`, lot.id, sellerId, buyerId, fees.lotPriceCents, fees.buyerFeeCents, fees.sellerCommissionCents, fees.sellerNetCents,
        fees.platformRevenueCents, fees.paymentFeeCents, fees.buyerTotalCents, haversineKm(l.lat, l.lng, bo.lat, bo.lng), String(days), actual],
    );
    await q.query("update lots set status = 'cloture', actual_weight_kg = $2, published_at = now() - ($3 || ' days')::interval, created_at = now() - ($3 || ' days')::interval where id = $1", [lot.id, actual, String(days + 4)]);
  };
  let hn = 1;
  const otherBuyers = buyers.filter((b) => b.id !== demoBuyer && b.id !== demoMixed).map((b) => b.id);
  const woodSellers = sellers.filter((x) => /Menuiserie|Ébénisterie|Charpente/.test(x.name) && x.id !== demoMixed).map((x) => x.id);
  for (let m = 11; m >= 1; m--) {
    // Vendeur démo : une à deux ventes par mois, volume croissant
    await histTx(demoSeller, m % 3 === 0 ? demoBuyer : otherBuyers[m % otherBuyers.length], LOT_TEMPLATES[m % 4], m, hn++);
    if (m < 6) await histTx(demoSeller, otherBuyers[(m + 3) % otherBuyers.length], LOT_TEMPLATES[0], m, hn++);
    // Acheteur démo : achats réguliers auprès d'autres vendeurs
    if (m % 2 === 0) await histTx(sellers[1 + (m % (sellers.length - 2))].id, demoBuyer, LOT_TEMPLATES[[0, 4, 6][m % 3]], m, hn++);
    // Mixte : vend de l'acier, achète du bois
    if (m % 2 === 1) await histTx(demoMixed, otherBuyers[(m + 5) % otherBuyers.length], LOT_TEMPLATES[[0, 1, 2][m % 3]], m, hn++);
    if (m % 3 !== 0 && woodSellers.length) await histTx(woodSellers[m % woodSellers.length], demoMixed, LOT_TEMPLATES[6 + (m % 2)], m, hn++);
  }
  // Lots en ligne du compte mixte (acier)
  for (const t of [LOT_TEMPLATES[0], LOT_TEMPLATES[2]]) {
    await createLot(
      demoMixed,
      { material: t.material, form: t.form, grade: t.grade, condition: "chute_propre", dimensions: "Longueurs 0,5 à 2,5 m", packaging: t.packaging,
        description: "Chutes de serrurerie, triées par section.", estimated_weight_kg: 640, estimated_weight_min_kg: 560, estimated_weight_max_kg: 720,
        price_per_t_eur: 430, legal_qualification: "a_confirmer", publish: true },
      { source: "photo", userId: admin.id, seedPhotos: [await seedPhoto(t.material, t.form, 0)] },
      q,
    );
  }

  // Favoris (acheteur démo et mixte)
  const pub = await q.query<{ id: string; material: string; seller_org_id: string }>("select id, material, seller_org_id from lots where status = 'publie' order by created_at desc");
  for (const l of pub.filter((x) => x.seller_org_id !== demoBuyer && x.material !== "bois").slice(0, 4))
    await q.query("insert into favorites(organization_id, lot_id) values ($1,$2) on conflict do nothing", [demoBuyer, l.id]);
  for (const l of pub.filter((x) => x.material === "bois" && x.seller_org_id !== demoMixed).slice(0, 3))
    await q.query("insert into favorites(organization_id, lot_id) values ($1,$2) on conflict do nothing", [demoMixed, l.id]);

  // Prospects CRM
  const prospects: [string, string, string, string, string][] = [
    ["Découpe Laser Hochfelden (fictive)", "Hochfelden", "Métallerie", "visite_usine", "demo_faite"],
    ["Fonderie du Florival (fictive)", "Guebwiller", "Fonderie", "cci_federation", "a_visiter"],
    ["Menuiserie Alu Wasselonne (fictive)", "Wasselonne", "Menuiserie alu", "salon", "inscrite"],
    ["Profilés Plastiques Soultz (fictive)", "Soultz", "Plasturgie", "editeur_erp", "a_visiter"],
    ["Atelier Chaudronnerie Ingwiller (fictive)", "Ingwiller", "Chaudronnerie", "bouche_a_oreille", "demo_faite"],
    ["Bois et Panneaux Munster (fictive)", "Munster", "Bois", "visite_usine", "active"],
  ];
  for (const p of prospects)
    await q.query("insert into prospects(company_name, city, sector, channel, status, notes) values ($1,$2,$3,$4,$5,'Contact fictif — données de démonstration')", p);

  // Notifications de bienvenue
  const notifs: [string, string, string, string, string, "sell" | "buy" | "system", number][] = [
    [demoSeller, "welcome", "Bienvenue sur La Bonne Chute", "Déclarez votre première chute en une photo.", "/app/vendre/declarer", "sell", 20],
    [demoSeller, "payment.released", "Paiement libéré", "Le virement de votre dernière vente est en route.", "/app/vendre/ventes", "sell", 2],
    [demoSeller, "subscription", "Votre relevé mensuel est disponible", "Commissions et ventes du mois dernier.", "/app/abonnement", "system", 6],
    [demoBuyer, "matching.suggestion", "3 nouveaux lots d'acier à moins de 30 km", "Correspondent à votre alerte « Acier ».", "/app/acheter/catalogue?matiere=acier", "buy", 1],
    [demoBuyer, "system", "Nouveau : favoris", "Gardez les lots qui vous intéressent d'un clic sur le cœur.", "/app/acheter/favoris", "system", 4],
    [demoMixed, "lot.sold", "Votre lot d'acier a trouvé preneur", "Préparez l'enlèvement : le paiement est sécurisé.", "/app/vendre/ventes", "sell", 1],
    [demoMixed, "matching.suggestion", "Chêne à 18 km", "Un panneau de chêne correspond à votre alerte « Bois ».", "/app/acheter/catalogue?matiere=bois", "buy", 0],
    [demoMixed, "welcome", "Deux espaces, un seul compte", "Basculez entre Vendre et Acheter depuis l'en-tête.", "/app", "system", 30],
  ];
  for (const [org, kind, title, body, link, scope, days] of notifs)
    await q.query("insert into notifications(organization_id, kind, title, body, link, scope, created_at) values ($1,$2,$3,$4,$5,$6, now() - ($7 || ' days')::interval)", [org, kind, title, body, link, scope, String(days)]);
  // Messages du compte mixte (fil acheteur sur un lot d'acier)
  const mixedLot = (await q.query<{ id: string }>("select id from lots where seller_org_id = $1 and status = 'publie' limit 1", [demoMixed]))[0];
  if (mixedLot) {
    await q.query("insert into messages(lot_id, thread_buyer_org_id, sender_org_id, body, created_at) values ($1,$2,$2,$3, now() - interval '5 hours')", [mixedLot.id, demoBuyer, "Bonjour, quelles sections pour les tubes ?"]);
    await q.query("insert into messages(lot_id, thread_buyer_org_id, sender_org_id, body, created_at) values ($1,$2,$3,$4, now() - interval '3 hours')", [mixedLot.id, demoBuyer, demoMixed, "Du 30×30 au 60×40, épaisseur 2 mm. Je peux trier par section."]);
  }

  // Certificats d'impact (vendeur démo + un vendeur abonné)
  const year = new Date().getFullYear();
  for (const id of [demoSeller, orgIds[2], demoMixed]) {
    const org = (await q.query<Org>("select * from organizations where id = $1", [id]))[0];
    await generateImpactCertificate(org, `${year}-01-01`, `${year}-12-31`, q);
  }
}
