import type { Queryable } from "./db";
import bcrypt from "bcryptjs";
import { getEntitlements } from "./entitlements";
import { createLot } from "./lots";
import { seedPhotoFactory } from "./seed-photos";
import { computeFees } from "@/lib/pricing";
import { haversineKm } from "@/lib/geo";
import { DEMO_PASSWORD } from "./seed";

/**
 * Complément de données de démonstration (v1) : ~50 entreprises supplémentaires, ~115 lots en ligne,
 * ~90 ventes passées avec avis, des conversations et des favoris. Toutes les entreprises sont FICTIVES.
 *
 * S'ajoute aux données existantes sans rien effacer, une seule fois (repère `demo_seed_extra` dans `settings`),
 * dans une transaction : soit tout est ajouté, soit rien.
 */
export const SEED_EXTRA_VERSION = 1;
const MARKER = "demo_seed_extra";

// Pseudo-aléatoire déterministe, indépendant du seed principal.
let state = 7331;
const rnd = () => {
  state = (state * 1664525 + 1013904223) % 4294967296;
  return state / 4294967296;
};
const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)]!;
const between = (a: number, b: number) => a + rnd() * (b - a);

const TOWNS: Record<string, [number, number, string]> = {
  Barr: [48.4078, 7.4497, "67140"],
  Rosheim: [48.4983, 7.4708, "67560"],
  Benfeld: [48.3708, 7.5928, "67230"],
  Marckolsheim: [48.1631, 7.5444, "67390"],
  Ribeauvillé: [48.195, 7.3194, "68150"],
  Kaysersberg: [48.1389, 7.2636, "68240"],
  Cernay: [47.8064, 7.1767, "68700"],
  Altkirch: [47.6233, 7.2394, "68130"],
  Wittenheim: [47.8094, 7.3369, "68270"],
  Kingersheim: [47.7917, 7.3264, "68260"],
  Ensisheim: [47.8656, 7.3522, "68190"],
  "Neuf-Brisach": [48.0178, 7.5283, "68600"],
  Lingolsheim: [48.5575, 7.6828, "67380"],
  Geispolsheim: [48.5156, 7.6447, "67118"],
  Bischheim: [48.6156, 7.7528, "67800"],
  Hœrdt: [48.6956, 7.7833, "67720"],
  Reichshoffen: [48.9333, 7.6667, "67110"],
  Ingwiller: [48.8731, 7.48, "67340"],
  Hochfelden: [48.7578, 7.5683, "67270"],
  Wasselonne: [48.6369, 7.4483, "67310"],
  Soultz: [47.8875, 7.2297, "68360"],
  Munster: [48.0408, 7.1339, "68140"],
  Strasbourg: [48.5734, 7.7521, "67100"],
  Mulhouse: [47.7508, 7.3359, "68200"],
  Colmar: [48.0794, 7.3585, "68000"],
  Haguenau: [48.8156, 7.7906, "67500"],
};
type Town = keyof typeof TOWNS;

interface Sector {
  kind: string;
  naf: string;
  sells: string[];
  wants: string[];
}
const SECTORS: Record<string, Sector> = {
  metal: { kind: "Métallerie", naf: "25.11Z", sells: ["acier"], wants: [] },
  chaudron: { kind: "Chaudronnerie", naf: "25.29Z", sells: ["acier", "inox"], wants: [] },
  laser: { kind: "Découpe Laser", naf: "25.62B", sells: ["acier", "inox", "aluminium"], wants: [] },
  alu: { kind: "Menuiserie Alu", naf: "25.12Z", sells: ["aluminium"], wants: [] },
  bois: { kind: "Menuiserie", naf: "16.23Z", sells: ["bois"], wants: [] },
  agencement: { kind: "Agencement", naf: "43.32A", sells: ["bois"], wants: ["bois", "plastique"] },
  plasturgie: { kind: "Plasturgie", naf: "22.29A", sells: ["plastique"], wants: [] },
  inox: { kind: "Inox Process", naf: "25.99B", sells: ["inox"], wants: [] },
  cuivre: { kind: "Électrotechnique", naf: "27.12Z", sells: ["cuivre_laiton"], wants: [] },
  decolletage: { kind: "Décolletage", naf: "25.62A", sells: ["cuivre_laiton", "acier"], wants: [] },
  carrosserie: { kind: "Carrosserie Industrielle", naf: "29.20Z", sells: ["acier", "aluminium"], wants: ["acier"] },
  signaletique: { kind: "Signalétique", naf: "18.12Z", sells: ["plastique"], wants: ["plastique", "aluminium"] },
  fablab: { kind: "Fablab", naf: "85.59B", sells: [], wants: ["bois", "plastique", "aluminium"] },
  ferronnier: { kind: "Ferronnerie", naf: "25.99B", sells: [], wants: ["acier"] },
  insertion: { kind: "Atelier d'insertion", naf: "88.99B", sells: [], wants: ["bois", "acier"] },
  serres: { kind: "Serres et Vérandas", naf: "25.11Z", sells: [], wants: ["aluminium", "acier"] },
  mobilier: { kind: "Mobilier", naf: "31.09B", sells: [], wants: ["bois", "acier"] },
  ebeniste: { kind: "Ébénisterie", naf: "31.09B", sells: [], wants: ["bois"] },
  maquette: { kind: "Prototypage", naf: "71.12B", sells: [], wants: ["plastique", "aluminium", "inox"] },
};

const ORGS: [keyof typeof SECTORS, Town, string?][] = [
  ["metal", "Barr"], ["metal", "Wittenheim"], ["metal", "Reichshoffen", "volume"], ["chaudron", "Cernay"], ["chaudron", "Lingolsheim", "volume"],
  ["laser", "Geispolsheim", "connecte"], ["laser", "Kingersheim"], ["laser", "Hochfelden", "volume"], ["alu", "Benfeld"], ["alu", "Altkirch"],
  ["alu", "Ingwiller"], ["bois", "Munster"], ["bois", "Rosheim"], ["bois", "Wasselonne"], ["bois", "Ribeauvillé"], ["agencement", "Bischheim", "volume"],
  ["agencement", "Colmar"], ["plasturgie", "Soultz", "volume"], ["plasturgie", "Ensisheim"], ["plasturgie", "Haguenau", "connecte"], ["decolletage", "Marckolsheim"],
  ["decolletage", "Mulhouse", "volume"], ["carrosserie", "Hœrdt"], ["carrosserie", "Neuf-Brisach"], ["signaletique", "Strasbourg"], ["signaletique", "Kaysersberg"],
  ["fablab", "Mulhouse"], ["fablab", "Colmar"], ["fablab", "Haguenau"], ["ferronnier", "Ribeauvillé"], ["ferronnier", "Barr"], ["ferronnier", "Altkirch"],
  ["insertion", "Strasbourg"], ["insertion", "Mulhouse"], ["insertion", "Wittenheim"], ["serres", "Benfeld"], ["serres", "Ensisheim"], ["mobilier", "Lingolsheim"],
  ["mobilier", "Kingersheim"], ["mobilier", "Hochfelden"], ["ebeniste", "Kaysersberg"], ["ebeniste", "Wasselonne"], ["maquette", "Geispolsheim"],
  ["maquette", "Strasbourg"], ["metal", "Soultz"], ["bois", "Hœrdt"],
  ["inox", "Ensisheim"], ["inox", "Lingolsheim", "volume"], ["inox", "Colmar"], ["cuivre", "Kingersheim"], ["cuivre", "Rosheim"], ["cuivre", "Haguenau", "volume"],
];
const NAME_STYLE = ["{k} {de}{t}", "{k} {t} Est", "{k} {t} & Fils", "{k} {de}{t}", "{k} Centre-Alsace"];
const de = (t: string) => (/^[AEIOUÉÈÊaeiou]/.test(t) ? "d'" : "de ");

const FIRST = ["Julie", "Thomas", "Claire", "Nicolas", "Sophie", "Lucas", "Émilie", "Pierre", "Laura", "Mathieu", "Céline", "Antoine", "Marion", "Julien", "Anne", "Hugo", "Pauline", "Vincent", "Léa", "Florian", "Manon", "Sébastien", "Camille", "Kevin"];
const LAST = ["Muller", "Schmitt", "Meyer", "Weber", "Klein", "Wolff", "Fischer", "Kieffer", "Herrmann", "Roth", "Hoffmann", "Bauer", "Koenig", "Zimmermann", "Ehrhart", "Schaeffer", "Lang", "Fritsch", "Haas", "Kuntz", "Walter", "Jung", "Huber", "Stoll"];

interface Tpl {
  material: string;
  form: string;
  grade: string;
  kg: [number, number];
  price: [number, number];
  packaging: string;
  dims: string;
  title?: string;
}
const TEMPLATES: Tpl[] = [
  { material: "acier", form: "tôle", grade: "S355", kg: [200, 2500], price: [320, 460], packaging: "Chutes de tôle en rack, rangées par épaisseur", dims: "Épaisseurs 3 à 12 mm, formats 0,3 à 1,5 m" },
  { material: "acier", form: "tôle", grade: "DX51D galvanisé", kg: [150, 1500], price: [380, 520], packaging: "Palette filmée", dims: "Épaisseur 1,5 mm, bandes de 0,2 à 1 m" },
  { material: "acier", form: "profilé", grade: "IPE S235", kg: [400, 4000], price: [330, 450], packaging: "Fagots cerclés", dims: "IPE 100 à 200, longueurs 1 à 4 m" },
  { material: "acier", form: "tube", grade: "S235 carré", kg: [150, 1200], price: [350, 480], packaging: "Fagots cerclés par section", dims: "Tubes 30×30 à 80×80, longueurs 0,5 à 3 m" },
  { material: "acier", form: "barre", grade: "42CrMo4", kg: [100, 900], price: [420, 600], packaging: "Caisse métallique", dims: "Ronds Ø 20 à 80 mm, longueurs 0,2 à 1 m" },
  { material: "acier", form: "rouleau", grade: "DC04", kg: [800, 5000], price: [450, 620], packaging: "Bobines sur berceau, neuves", dims: "Largeur 600 à 1250 mm" },
  { material: "acier", form: "copeaux", grade: "Copeaux d'usinage", kg: [500, 3000], price: [120, 200], packaging: "Benne, copeaux égouttés", dims: "Copeaux courts" },
  { material: "inox", form: "tube", grade: "316L", kg: [60, 600], price: [1100, 1600], packaging: "Fagots protégés", dims: "Ø 20 à 60 mm, longueurs 1 à 3 m" },
  { material: "inox", form: "barre", grade: "303", kg: [50, 400], price: [1000, 1400], packaging: "Bacs gerbables", dims: "Ronds Ø 10 à 50 mm" },
  { material: "inox", form: "tôle", grade: "316L brossé", kg: [80, 700], price: [950, 1350], packaging: "Palette, film de protection conservé", dims: "Épaisseurs 1 à 3 mm" },
  { material: "aluminium", form: "tôle", grade: "5754", kg: [100, 800], price: [950, 1400], packaging: "Palette, chutes calibrées", dims: "Épaisseurs 2 à 6 mm" },
  { material: "aluminium", form: "plaque", grade: "5083", kg: [80, 600], price: [1300, 1800], packaging: "Plaques sur palette", dims: "Épaisseurs 10 à 40 mm" },
  { material: "aluminium", form: "profilé", grade: "6063 thermolaqué", kg: [100, 900], price: [900, 1300], packaging: "Profilés de menuiserie en fagots", dims: "Longueurs 0,5 à 2,5 m" },
  { material: "aluminium", form: "tube", grade: "6060", kg: [50, 400], price: [1000, 1400], packaging: "Fagots", dims: "Ø 20 à 50 mm" },
  { material: "cuivre_laiton", form: "barre", grade: "CuZn39Pb3", kg: [40, 300], price: [3600, 5200], packaging: "Bacs gerbables", dims: "Ronds et hexagones Ø 8 à 40 mm" },
  { material: "cuivre_laiton", form: "tube", grade: "Cu-DHP", kg: [30, 250], price: [4800, 6500], packaging: "Couronnes et longueurs", dims: "Ø 10 à 28 mm" },
  { material: "cuivre_laiton", form: "plaque", grade: "CuZn37", kg: [40, 200], price: [3800, 5000], packaging: "Caisse bois", dims: "Épaisseurs 1 à 5 mm" },
  { material: "bois", form: "panneau", grade: "Contreplaqué bouleau", kg: [150, 1500], price: [180, 320], packaging: "Panneaux empilés sur palette", dims: "Épaisseurs 12 à 24 mm, formats 0,3 à 1,2 m" },
  { material: "bois", form: "panneau", grade: "MDF", kg: [200, 2000], price: [90, 180], packaging: "Palette filmée", dims: "Épaisseurs 16 à 22 mm" },
  { material: "bois", form: "panneau", grade: "OSB3", kg: [200, 1800], price: [80, 160], packaging: "Palette", dims: "Épaisseurs 12 à 18 mm" },
  { material: "bois", form: "vrac", grade: "Chêne massif", kg: [200, 1500], price: [220, 420], packaging: "Caisse-palette", dims: "Chutes de débit 0,2 à 1 m" },
  { material: "bois", form: "palette", grade: "Épicéa raboté", kg: [300, 2500], price: [110, 200], packaging: "Fagots sur palette", dims: "Sections 45×95 à 63×175" },
  { material: "plastique", form: "plaque", grade: "PMMA", kg: [50, 500], price: [600, 1000], packaging: "Plaques avec film de protection", dims: "Épaisseurs 3 à 10 mm" },
  { material: "plastique", form: "plaque", grade: "Polycarbonate", kg: [50, 400], price: [700, 1100], packaging: "Plaques sur palette", dims: "Épaisseurs 4 à 16 mm" },
  { material: "plastique", form: "plaque", grade: "PVC expansé", kg: [80, 600], price: [180, 320], packaging: "Plaques empilées", dims: "Épaisseurs 3 à 10 mm" },
  { material: "plastique", form: "tube", grade: "PVC", kg: [100, 800], price: [150, 280], packaging: "Fagots", dims: "Ø 32 à 125 mm" },
  { material: "plastique", form: "granulés", grade: "PEBD", kg: [300, 2000], price: [450, 750], packaging: "Big-bag, surstock non utilisé", dims: "Granulés" },
  { material: "plastique", form: "rouleau", grade: "Film PE", kg: [100, 900], price: [250, 450], packaging: "Rouleaux neufs sur palette", dims: "Laize 500 à 1500 mm" },
  { material: "autre", form: "rouleau", grade: "Mousse PE d'emballage", kg: [40, 300], price: [150, 300], packaging: "Rouleaux propres", dims: "Épaisseurs 2 à 10 mm", title: "Mousse PE d'emballage en rouleaux" },
];

const DESCRIPTIONS = [
  "Chutes issues de notre production courante. Visible sur rendez-vous, chargement au chariot élévateur possible.",
  "Fin de série : matière neuve restée en stock après un chantier annulé. Certificats matière disponibles.",
  "Chutes triées par épaisseur et par nuance, stockées à l'abri. Enlèvement en semaine de 7 h à 16 h.",
  "Matière propre, sans peinture ni huile. Nous pouvons aider au chargement (quai et chariot).",
  "Chutes de découpe régulières, environ une palette par semaine. Possibilité d'enlèvement récurrent.",
  "Restes d'un gros chantier, longueurs utiles pour de petites fabrications. Photos supplémentaires sur demande.",
  "Stock dormant à libérer rapidement pour faire de la place dans l'atelier. Prix négociable pour un enlèvement rapide.",
];
const REVIEWS_SELLER = [
  "Matière conforme à l'annonce, enlèvement rapide.",
  "Très bon contact, chutes bien triées.",
  "Poids réel conforme, rien à redire.",
  "Lot propre et bien emballé, je recommande.",
  "Un peu d'attente au chargement mais matière impeccable.",
  "Parfait pour nos petites séries, on reviendra.",
  "Quelques pièces oxydées, mais le prix en tenait compte.",
  "Vendeur arrangeant sur le créneau d'enlèvement.",
];
const REVIEWS_BUYER = ["Acheteur ponctuel.", "Enlèvement à l'heure, merci.", "Paiement rapide, échange simple.", "Très bon contact."];
const QUESTIONS = [
  "Bonjour, est-ce que la matière est toujours disponible ?",
  "Bonjour, pouvez-vous préciser les épaisseurs ?",
  "Est-il possible de passer voir le lot jeudi matin ?",
  "Avez-vous un quai de chargement ou faut-il venir avec un hayon ?",
  "Bonjour, accepteriez-vous de séparer le lot en deux ?",
];
const ANSWERS = [
  "Bonjour, oui toujours disponible. Passez quand vous voulez en semaine.",
  "Bonjour, de 3 à 8 mm principalement. Je peux vous envoyer une photo détaillée.",
  "Jeudi matin c'est parfait, demandez l'atelier à l'accueil.",
  "Nous avons un chariot élévateur, pas besoin de hayon.",
  "C'est possible, à partir de la moitié du lot environ.",
];

export async function seedExtraIfMissing(q: Queryable): Promise<boolean> {
  const done = await q.one<{ value: unknown }>("select value from settings where key = $1", [MARKER]);
  if (done && Number(done.value) >= SEED_EXTRA_VERSION) return false;
  const base = await q.one<{ n: number }>("select count(*)::int as n from organizations");
  if (!base || base.n === 0) return false; // le seed principal d'abord
  await seedExtra(q);
  await q.query(
    `insert into settings(key, value, description) values ($1, $2, 'Version du complément de données de démonstration')
     on conflict (key) do update set value = excluded.value, updated_at = now()`,
    [MARKER, JSON.stringify(SEED_EXTRA_VERSION)],
  );
  return true;
}

async function seedExtra(q: Queryable) {
  // Dans une transaction, now() est figé : toutes les lignes créées ici ont created_at >= t0.
  const t0 = (await q.one<{ t: string }>("select now()::text as t"))!.t;
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const region = await q.one<{ id: string }>("select id from regions order by created_at limit 1");
  const demo = await q.query<{ email: string; org: string }>(
    "select u.email, m.organization_id as org from users u join memberships m on m.user_id = u.id where u.email in ('vendeur@demo','acheteur@demo','mixte@demo')",
  );
  const demoOrg = (e: string) => demo.find((d) => d.email === e)?.org;
  const demoSeller = demoOrg("vendeur@demo");
  const demoBuyer = demoOrg("acheteur@demo");
  const seq = (await q.one<{ n: number }>("select count(*)::int as n from organizations"))!.n;

  // Entreprises et comptes
  type NewOrg = { id: string; userId: string; sector: Sector; town: Town; sells: boolean; buys: boolean };
  const orgs: NewOrg[] = [];
  const used = new Set<string>();
  for (const [i, [sk, town, plan]] of ORGS.entries()) {
    const sector = SECTORS[sk]!;
    let name = "";
    for (let tries = 0; tries < 10 && (!name || used.has(name)); tries++)
      name = `${(sector.sells.length ? pick(NAME_STYLE) : "{k} {de}{t}").replace("{k}", sector.kind).replace("{de}", de(town)).replace("{t}", town)} (fictive)`;
    used.add(name);
    const [lat, lng, cp] = TOWNS[town];
    const sells = sector.sells.length > 0;
    const buys = sector.wants.length > 0 || !sells;
    const p = sells ? (plan ?? "essentiel") : "essentiel";
    const street = `${1 + Math.floor(rnd() * 60)} ${pick(["rue de l'Industrie", "rue des Artisans", "zone d'activités Nord", "rue du Commerce", "route de Strasbourg", "rue de la Gare", "allée des Métiers"])}`;
    const org = await q.one<{ id: string }>(
      `insert into organizations(name, siret, naf_code, address, postal_code, city, lat, lng, can_sell, can_buy, plan, subscription_status,
        verification_status, stripe_onboarded, stripe_account_id, region_id, email, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17, now() - ($18 || ' days')::interval) returning id`,
      [
        name, fakeSiret(5000 + seq + i), sector.naf, `${street}, ${cp} ${town}`, cp, town,
        lat + (rnd() - 0.5) * 0.03, lng + (rnd() - 0.5) * 0.03, sells, buys, p, p === "essentiel" ? "none" : "active",
        i % 11 === 5 ? "pending" : "verified", sells, sells ? `acct_simule_x${i}` : null, region?.id ?? null,
        `contact.x${i}@exemple.invalid`, String(20 + Math.floor(rnd() * 400)),
      ],
    );
    const user = await q.one<{ id: string }>(
      "insert into users(email, password_hash, full_name, last_mode) values ($1,$2,$3,$4) returning id",
      [`client${i + 1}@demo`, hash, `${pick(FIRST)} ${pick(LAST)}`, sells ? "sell" : "buy"],
    );
    await q.query("insert into memberships(user_id, organization_id, role) values ($1,$2,'owner')", [user!.id, org!.id]);
    orgs.push({ id: org!.id, userId: user!.id, sector, town, sells, buys });
  }

  // Alertes des acheteurs
  for (const o of orgs.filter((x) => x.buys)) {
    const [lat, lng] = TOWNS[o.town];
    const wanted = o.sector.wants.length ? o.sector.wants : ["acier"];
    for (const m of wanted)
      await q.query("insert into buyer_alerts(organization_id, material, lat, lng, radius_km, frequency) values ($1,$2,$3,$4,$5,$6)", [
        o.id, m, lat, lng, pick([30, 40, 50]), pick(["daily", "daily", "immediate"]),
      ]);
  }

  const seedPhoto = seedPhotoFactory(q);
  const sellers = orgs.filter((o) => o.sells);
  const tplFor = (o: NewOrg) => pick(TEMPLATES.filter((t) => o.sector.sells.includes(t.material)));
  const lotInput = (t: Tpl, kg: number, price: number, publish: boolean, desc: string) => ({
    material: t.material, form: t.form, grade: t.grade, title: t.title,
    condition: /neuve|neuf|surstock/i.test(t.packaging) ? "neuf_non_utilise" : pick(["chute_propre", "chute_propre", "chute_propre", "legerement_oxyde"]),
    dimensions: t.dims, packaging: t.packaging, description: desc,
    estimated_weight_kg: kg, estimated_weight_min_kg: Math.round(kg * 0.88), estimated_weight_max_kg: Math.round(kg * 1.12),
    price_per_t_eur: price, legal_qualification: pick(["a_confirmer", "a_confirmer", "sous_produit", "dechet"]), publish,
  });

  // Lots en ligne (3 à 6 par vendeur)
  const live: { id: string; seller: NewOrg }[] = [];
  let k = 0;
  for (const s of sellers) {
    const n = 3 + Math.floor(rnd() * 4);
    for (let j = 0; j < n; j++, k++) {
      const t = tplFor(s);
      const kg = Math.round(between(t.kg[0], t.kg[1]) / 10) * 10;
      const lot = await createLot(
        s.id,
        lotInput(t, kg, Math.round(between(t.price[0], t.price[1]) / 5) * 5, k % 17 !== 3, pick(DESCRIPTIONS)),
        {
          source: k % 6 === 1 ? "excel" : k % 13 === 2 ? "api" : "photo",
          userId: s.userId,
          seedPhotos: await Promise.all(Array.from({ length: 1 + (k % 3) }, (_, v) => seedPhoto(t.material, t.form, (k + v) % 2))),
        },
        q,
      );
      const age = Math.floor(rnd() * 35);
      await q.query(
        `update lots set published_at = now() - ($2 || ' days')::interval, created_at = now() - ($2 || ' days')::interval,
           expires_at = now() + ((60 - $2::int) || ' days')::interval where id = $1 and published_at is not null`,
        [lot.id, String(age)],
      );
      if (k % 17 !== 3) live.push({ id: lot.id, seller: s });
    }
  }

  // Ventes passées (12 mois) avec avis
  const buyers = [
    ...orgs.filter((o) => o.buys),
    ...(await q.query<{ id: string }>("select id from organizations where can_buy and id <> all($1::uuid[])", [orgs.map((o) => o.id)])).map((r) => ({ id: r.id })),
  ];
  for (let n = 0; n < 90; n++) {
    const s = sellers[n % sellers.length]!;
    let b = pick(buyers);
    if (b.id === s.id || b.id === demoBuyer) b = buyers[(n * 7) % buyers.length]!;
    if (b.id === s.id) continue;
    const t = tplFor(s);
    const kg = Math.round(between(t.kg[0], t.kg[1] * 0.7) / 10) * 10;
    const lot = await createLot(s.id, lotInput(t, kg, Math.round(between(t.price[0], t.price[1]) / 5) * 5, true, "Lot vendu (historique de démonstration)."), {
      source: "photo", userId: s.userId, seedPhotos: [await seedPhoto(t.material, t.form, n % 2)],
    }, q);
    const l = (await q.one<{ total_price_cents: string; lat: number; lng: number }>("select total_price_cents, lat, lng from lots where id = $1", [lot.id]))!;
    const bo = (await q.one<{ lat: number; lng: number }>("select lat, lng from organizations where id = $1", [b.id]))!;
    const ent = await getEntitlements(s.id, q);
    const fees = computeFees(Number(l.total_price_cents), ent, 0);
    const actual = Math.round(kg * (0.93 + rnd() * 0.12));
    const days = Math.floor(rnd() * 350) + 5;
    const tx = await q.one<{ id: string }>(
      `insert into transactions(reference, lot_id, seller_org_id, buyer_org_id, lot_price_cents, buyer_fee_cents, seller_commission_cents, seller_net_cents,
        platform_revenue_cents, payment_fee_cents, delivery_cost_cents, buyer_total_cents, seller_plan, logistics, status, payment_mode, distance_km,
        paid_at, received_at, released_at, auto_release_at, actual_weight_kg, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,0,$11,$12,'enlevement','libere','simule',$13,
        now() - ($14 || ' days')::interval, now() - ($14 || ' days')::interval + interval '2 days', now() - ($14 || ' days')::interval + interval '2 days',
        now() - ($14 || ' days')::interval + interval '7 days', $15, now() - ($14 || ' days')::interval) returning id`,
      [`TX-HX-${String(n + 1).padStart(3, "0")}`, lot.id, s.id, b.id, fees.lotPriceCents, fees.buyerFeeCents, fees.sellerCommissionCents, fees.sellerNetCents,
        fees.platformRevenueCents, fees.paymentFeeCents, fees.buyerTotalCents, ent.plan, haversineKm(l.lat, l.lng, bo.lat, bo.lng), String(days), actual],
    );
    await q.query(
      "update lots set status = 'cloture', actual_weight_kg = $2, published_at = now() - ($3 || ' days')::interval, created_at = now() - ($3 || ' days')::interval where id = $1",
      [lot.id, actual, String(days + 4)],
    );
    if (rnd() < 0.75) {
      const score = rnd() < 0.15 ? 3 : rnd() < 0.5 ? 4 : 5;
      await q.query("insert into ratings(transaction_id, rater_org_id, rated_org_id, score, comment, created_at) values ($1,$2,$3,$4,$5, now() - ($6 || ' days')::interval)", [
        tx!.id, b.id, s.id, score, pick(REVIEWS_SELLER), String(days - 3),
      ]);
    }
    if (rnd() < 0.4)
      await q.query("insert into ratings(transaction_id, rater_org_id, rated_org_id, score, comment, created_at) values ($1,$2,$3,5,$4, now() - ($5 || ' days')::interval)", [
        tx!.id, s.id, b.id, pick(REVIEWS_BUYER), String(days - 3),
      ]);
  }

  // Conversations : entre nouvelles entreprises, et quelques questions sur les lots du vendeur démo.
  const userOf = new Map(orgs.map((o) => [o.id, o.userId]));
  const thread = async (lotId: string, sellerId: string, buyerId: string, hoursAgo: number) => {
    const i = Math.floor(rnd() * QUESTIONS.length);
    const m1 = await q.one<{ id: string }>(
      "insert into messages(lot_id, thread_buyer_org_id, sender_org_id, sender_user_id, body, created_at) values ($1,$2,$2,$3,$4, now() - ($5 || ' hours')::interval) returning id",
      [lotId, buyerId, userOf.get(buyerId) ?? null, QUESTIONS[i], String(hoursAgo)],
    );
    const m2 = await q.one<{ id: string }>(
      "insert into messages(lot_id, thread_buyer_org_id, sender_org_id, sender_user_id, body, created_at) values ($1,$2,$3,$4,$5, now() - ($6 || ' hours')::interval) returning id",
      [lotId, buyerId, sellerId, userOf.get(sellerId) ?? null, ANSWERS[i], String(Math.max(0, hoursAgo - 2))],
    );
    const reactor = userOf.get(buyerId);
    if (reactor && rnd() < 0.6)
      await q.query("insert into message_reactions(message_id, user_id, organization_id, emoji) values ($1,$2,$3,$4) on conflict do nothing", [m2!.id, reactor, buyerId, pick(["👍", "🙏", "✅"])]);
    return m1;
  };
  const newBuyers = orgs.filter((o) => o.buys);
  for (let n = 0; n < 14 && live.length; n++) {
    const l = live[(n * 5) % live.length]!;
    const b = newBuyers[(n * 3) % newBuyers.length]!;
    if (b.id !== l.seller.id) await thread(l.id, l.seller.id, b.id, 4 + n * 9);
  }
  if (demoSeller) {
    const demoLots = await q.query<{ id: string }>("select id from lots where seller_org_id = $1 and status = 'publie' order by created_at desc limit 3", [demoSeller]);
    for (const [n, l] of demoLots.entries()) await thread(l.id, demoSeller, newBuyers[n * 4 % newBuyers.length]!.id, 6 + n * 20);
  }

  // Favoris des nouveaux acheteurs
  for (const b of newBuyers)
    for (const l of live.filter((x) => x.seller.id !== b.id).slice(Math.floor(rnd() * 20)).slice(0, 2))
      await q.query("insert into favorites(organization_id, lot_id) values ($1,$2) on conflict do nothing", [b.id, l.id]);

  // Les créations de lots ont déclenché des alertes : on ne garde que les plus récentes pour ne pas noyer les boîtes de réception.
  await q.query(
    `delete from notifications where created_at >= $1::timestamptz and kind = 'alert.match'
       and id not in (select id from notifications where created_at >= $1::timestamptz and kind = 'alert.match' order by created_at desc limit 8)`,
    [t0],
  );
  await q.query("delete from email_outbox where created_at >= $1::timestamptz", [t0]);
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
