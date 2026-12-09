import "server-only";
import { getDb, type Queryable } from "./db";
import { getNumber } from "./settings";
import { subscriptionBreakEvenCents } from "@/lib/pricing";
import { eur, materialLabel, weight } from "@/lib/format";

/**
 * Données des tableaux de bord Vendre / Acheter (espace unique /app).
 * Toutes les valeurs viennent de la base ; le gain « vs ferrailleur » et l'économie « vs neuf »
 * s'appuient sur les prix de référence (milieu de fourchette) — non affichés si la référence manque.
 */

const MONTHS_FR = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

/** 12 derniers mois (du plus ancien au plus récent) : clés AAAA-MM et libellés courts. */
export function last12Months(now = new Date()) {
  const out: { key: string; label: string }[] = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    out.push({ key: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`, label: MONTHS_FR[d.getUTCMonth()] });
  }
  return out;
}

const DONE = "('libere','receptionne','rembourse_partiel')";
const ACTIVE = "('paye','a_retirer','livre','receptionne','litige','libere','rembourse_partiel')";

type MonthRow = { m: string; net: string; kg: string; gain: string | null; saved: string | null; spent: string };

async function monthly(orgId: string, side: "seller" | "buyer", q: Queryable) {
  const col = side === "seller" ? "t.seller_org_id" : "t.buyer_org_id";
  const rows = await q.query<MonthRow>(
    `select to_char(coalesce(t.released_at, t.received_at, t.paid_at), 'YYYY-MM') as m,
            sum(t.seller_net_cents) as net,
            sum(t.buyer_total_cents - t.delivery_cost_cents) as spent,
            sum(coalesce(t.actual_weight_kg, l.estimated_weight_kg)) as kg,
            sum(t.seller_net_cents - (coalesce(t.actual_weight_kg, l.estimated_weight_kg) / 1000.0)
                * ((rp.recycler_price_min_eur_t + rp.recycler_price_max_eur_t) / 2.0) * 100) as gain,
            sum((coalesce(t.actual_weight_kg, l.estimated_weight_kg) / 1000.0)
                * ((rp.new_price_min_eur_t + rp.new_price_max_eur_t) / 2.0) * 100 - (t.buyer_total_cents - t.delivery_cost_cents)) as saved
     from transactions t join lots l on l.id = t.lot_id
     left join reference_prices rp on rp.material = l.material and rp.form is null
     where ${col} = $1 and t.status in ${ACTIVE} and coalesce(t.released_at, t.received_at, t.paid_at) > now() - interval '12 months'
     group by 1`,
    [orgId],
  );
  const by = new Map(rows.map((r) => [r.m, r]));
  return last12Months().map(({ key, label }) => {
    const r = by.get(key);
    return {
      label,
      netCents: Number(r?.net ?? 0),
      spentCents: Number(r?.spent ?? 0),
      tonnes: Number(r?.kg ?? 0) / 1000,
      gainCents: r?.gain == null ? 0 : Math.max(0, Math.round(Number(r.gain))),
      savedCents: r?.saved == null ? 0 : Math.max(0, Math.round(Number(r.saved))),
    };
  });
}

export type NextAction = { title: string; body?: string; href: string; cta: string; tone: "accent" | "warning" | "success" };

export async function sellDashboard(org: { id: string; plan: string; stripe_onboarded: boolean; lat: number | null; lng: number | null; can_buy: boolean }) {
  const db = await getDb();
  const [series, pipeline, toRelease, pickups, lotsLive, recent, buyersNear, tipLot, monthNet] = await Promise.all([
    monthly(org.id, "seller", db),
    db.query<{ id: string; title: string; material: string; form: string | null; status: string; total_price_cents: string; estimated_weight_kg: string; updated_at: string }>(
      `select id, title, material, form, status, total_price_cents, estimated_weight_kg, updated_at from lots
       where seller_org_id = $1 and status in ('brouillon','publie','reserve','paye','a_retirer','receptionne') order by updated_at desc limit 40`,
      [org.id],
    ),
    db.query<{ id: string; reference: string; title: string }>(
      `select t.id, t.reference, l.title from transactions t join lots l on l.id = t.lot_id where t.seller_org_id = $1 and t.status = 'livre' order by t.updated_at limit 5`,
      [org.id],
    ),
    db.query<{ id: string; title: string; pickup_slot: string | null; buyer: string }>(
      `select t.id, l.title, t.pickup_slot, o.name as buyer from transactions t join lots l on l.id = t.lot_id join organizations o on o.id = t.buyer_org_id
       where t.seller_org_id = $1 and t.status = 'a_retirer' order by t.pickup_slot nulls last limit 3`,
      [org.id],
    ),
    db.one<{ n: number }>("select count(*)::int as n from lots where seller_org_id = $1 and status = 'publie'", [org.id]),
    db.query<{ at: string; kind: string; text: string; href: string | null }>(
      `(select n.created_at as at, n.kind, n.title as text, n.link as href from notifications n where n.organization_id = $1 and n.scope in ('sell','system') order by n.created_at desc limit 6)
       union all
       (select r.created_at, 'rating', 'Avis ' || r.score || '/5 reçu' || coalesce(' : « ' || left(r.comment, 60) || ' »', ''), null from ratings r where r.rated_org_id = $1 order by r.created_at desc limit 2)
       order by at desc limit 7`,
      [org.id],
    ),
    org.lat == null
      ? Promise.resolve([])
      : db.query<{ material: string; n: number }>(
          `select a.material, count(distinct a.organization_id)::int as n from buyer_alerts a join organizations o on o.id = a.organization_id
           where a.active and a.organization_id <> $1 and o.status = 'active' and distance_km(a.lat, a.lng, $2, $3) <= a.radius_km
           group by a.material order by n desc`,
          [org.id, org.lat, org.lng],
        ),
    db.one<{ id: string; title: string; ratio: string; published_at: string }>(
      `select l.id, l.title, l.price_per_t_cents / nullif(((rp.new_price_min_eur_t + rp.new_price_max_eur_t) / 2.0) * 100, 0) as ratio, l.published_at
       from lots l join reference_prices rp on rp.material = l.material and rp.form is null
       where l.seller_org_id = $1 and l.status = 'publie' and rp.new_price_min_eur_t is not null order by ratio desc limit 1`,
      [org.id],
    ),
    db.one<{ net: string }>(
      `select coalesce(sum(seller_net_cents),0) as net from transactions where seller_org_id = $1 and status in ${DONE} and released_at >= date_trunc('month', now())`,
      [org.id],
    ),
  ]);

  const coefMax = await getNumber("price_coef_max", db);
  const monthlyFee = Number((await db.one<{ c: string }>("select monthly_price_cents as c from plans where code = 'volume'"))?.c ?? 15900);
  const essentielRate = Number((await db.one<{ r: string }>("select seller_commission_rate as r from plans where code = 'essentiel'"))?.r ?? 0.06);
  const breakEven = subscriptionBreakEvenCents(monthlyFee, essentielRate);
  const avgMonthlySales = series.slice(-3).reduce((s, m) => s + m.netCents, 0) / 3 / (1 - essentielRate);

  let next: NextAction;
  if (toRelease.length > 0)
    next = { title: `${toRelease.length} lot(s) livré(s) attendent la pesée de l'acheteur`, body: "Relancez l'acheteur depuis la vente : la pesée libère votre paiement.", href: `/app/vendre/ventes/${toRelease[0].id}`, cta: "Voir la vente", tone: "warning" };
  else if (pickups.length > 0)
    next = {
      title: `${pickups[0].buyer} vient chercher « ${pickups[0].title} »`,
      body: pickups[0].pickup_slot ? `Créneau proposé : ${new Date(pickups[0].pickup_slot).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}.` : "Convenez du créneau dans la messagerie du lot.",
      href: `/app/vendre/ventes/${pickups[0].id}`,
      cta: "Préparer l'enlèvement",
      tone: "accent",
    };
  else if (!org.stripe_onboarded) next = { title: "Activez vos paiements pour être payé", body: "2 minutes, géré par Stripe. Sans cela, vos ventes restent bloquées.", href: "/app/compte#paiements", cta: "Activer mes paiements", tone: "warning" };
  else if ((lotsLive?.n ?? 0) === 0) next = { title: "Aucun lot en ligne", body: "Une photo de la benne suffit : la reconnaissance propose matière, poids et prix.", href: "/app/vendre/declarer", cta: "Déclarer des chutes", tone: "accent" };
  else next = { title: `${lotsLive?.n} lot(s) en ligne, visibles des acheteurs proches`, body: "Tout est à jour. Déclarez vos prochaines chutes dès qu'elles sortent de la ligne.", href: "/app/vendre/lots", cta: "Voir mes lots", tone: "success" };

  const tip =
    tipLot && Number(tipLot.ratio) > coefMax
      ? { text: `« ${tipLot.title} » est à ${Math.round(Number(tipLot.ratio) * 100)} % du prix du neuf : baissez-le de 5 % pour vendre plus vite.`, href: `/app/vendre/lots/${tipLot.id}` }
      : buyersNear[0]
        ? { text: `${buyersNear[0].n} acheteur(s) à proximité ont une alerte « ${materialLabel(buyersNear[0].material)} » : vos chutes de cette matière partiront vite.`, href: "/app/vendre/declarer" }
        : { text: "Des photos nettes, à la lumière du jour, augmentent la confiance de l'IA et des acheteurs.", href: "/app/vendre/declarer" };

  return {
    series,
    next,
    tip,
    pipeline,
    recent,
    buyersNear,
    lotsLive: lotsLive?.n ?? 0,
    monthNetCents: Number(monthNet?.net ?? 0),
    totals: {
      gainCents: series.reduce((s, m) => s + m.gainCents, 0),
      tonnes: series.reduce((s, m) => s + m.tonnes, 0),
      netCents: series.reduce((s, m) => s + m.netCents, 0),
    },
    plan: { isEssentiel: org.plan === "essentiel", breakEvenCents: breakEven, avgMonthlySalesCents: Math.round(avgMonthlySales), formattedBreakEven: eur(breakEven, { decimals: false }) },
  };
}

export async function buyDashboard(org: { id: string; lat: number | null; lng: number | null }) {
  const db = await getDb();
  const radius = await getNumber("match_radius_km", db);
  const [series, open, alerts, fresh, toConfirm, favCount] = await Promise.all([
    monthly(org.id, "buyer", db),
    db.query<{ id: string; reference: string; title: string; material: string; status: string; logistics: string; buyer_total_cents: string; paid_at: string | null }>(
      `select t.id, t.reference, l.title, l.material, t.status, t.logistics, t.buyer_total_cents, t.paid_at from transactions t join lots l on l.id = t.lot_id
       where t.buyer_org_id = $1 and t.status in ('en_attente_paiement','paye','a_retirer','livre','receptionne','litige') order by t.created_at desc limit 6`,
      [org.id],
    ),
    db.query<{ id: string; material: string; form: string | null; radius_km: number; max_price_per_t_cents: string | null; active: boolean; frequency: string; matches: number }>(
      `select a.*, (select count(*)::int from lots l where l.status = 'publie' and l.material = a.material and l.seller_org_id <> a.organization_id
                    and distance_km(l.lat, l.lng, a.lat, a.lng) <= a.radius_km and (a.max_price_per_t_cents is null or l.price_per_t_cents <= a.max_price_per_t_cents)) as matches
       from buyer_alerts a where a.organization_id = $1 order by a.active desc, a.created_at desc`,
      [org.id],
    ),
    org.lat == null
      ? Promise.resolve([])
      : db.query<{ id: string; title: string; material: string; form: string | null; condition: string; estimated_weight_kg: string; total_price_cents: string; price_per_t_cents: string; d: number; photo: string | null; photo_blur: string | null; published_at: string; seller_verified: boolean; new_mid: string | null; lat: number; lng: number }>(
          `select l.id, l.title, l.material, l.form, l.condition, l.estimated_weight_kg, l.total_price_cents, l.price_per_t_cents, l.published_at,
                  round(l.lat::numeric, 2)::float8 as lat, round(l.lng::numeric, 2)::float8 as lng,
                  round(distance_km(l.lat, l.lng, $2, $3)::numeric, 0)::int as d,
                  (select p.storage_path from lot_photos p where p.lot_id = l.id order by p.position limit 1) as photo,
                  (select p.blur from lot_photos p where p.lot_id = l.id order by p.position limit 1) as photo_blur,
                  o.verification_status = 'verified' as seller_verified,
                  ((rp.new_price_min_eur_t + rp.new_price_max_eur_t) / 2.0) as new_mid
           from lots l join organizations o on o.id = l.seller_org_id
           left join reference_prices rp on rp.material = l.material and rp.form is null
           where l.status = 'publie' and l.seller_org_id <> $1 and distance_km(l.lat, l.lng, $2, $3) <= $4
           order by exists (select 1 from buyer_alerts a where a.organization_id = $1 and a.active and a.material = l.material) desc, l.published_at desc, d asc limit 10`,
          [org.id, org.lat, org.lng, radius],
        ),
    db.query<{ id: string; title: string }>(
      `select t.id, l.title from transactions t join lots l on l.id = t.lot_id where t.buyer_org_id = $1 and t.status in ('a_retirer','livre') order by t.updated_at limit 3`,
      [org.id],
    ),
    db.one<{ n: number }>("select count(*)::int as n from favorites where organization_id = $1", [org.id]),
  ]);
  const pendingPay = open.find((t) => t.status === "en_attente_paiement");
  const alertMatches = alerts.filter((a) => a.active).reduce((s, a) => s + a.matches, 0);
  let next: NextAction;
  if (toConfirm.length > 0) next = { title: `Confirmez la réception de « ${toConfirm[0].title} »`, body: "Pesez la matière à l'arrivée : la pesée fait foi et libère le paiement du vendeur.", href: `/app/acheter/achats/${toConfirm[0].id}`, cta: "Confirmer la réception", tone: "warning" };
  else if (pendingPay) next = { title: `Paiement en attente : « ${pendingPay.title} »`, body: "Le lot vous est réservé pendant 2 heures.", href: `/app/acheter/paiement/${pendingPay.id}`, cta: "Payer", tone: "warning" };
  else if (alertMatches > 0) next = { title: `${alertMatches} lot(s) correspondent à vos alertes`, body: `Dans un rayon de ${radius} km, triés par distance.`, href: "/app/acheter/catalogue", cta: "Voir les lots", tone: "accent" };
  else if (alerts.length === 0) next = { title: "Créez votre première alerte", body: "Soyez prévenu dès qu'une chute de votre matière est publiée près de chez vous.", href: "/app/acheter/alertes", cta: "Créer une alerte", tone: "accent" };
  else next = { title: "Rien à faire pour l'instant", body: "Vos alertes veillent. Parcourez le catalogue pour les bonnes affaires du jour.", href: "/app/acheter/catalogue", cta: "Parcourir", tone: "success" };
  return {
    series,
    next,
    open,
    alerts,
    fresh,
    favCount: favCount?.n ?? 0,
    radius,
    totals: {
      savedCents: series.reduce((s, m) => s + m.savedCents, 0),
      tonnes: series.reduce((s, m) => s + m.tonnes, 0),
      openCount: open.filter((t) => t.status !== "en_attente_paiement").length,
      activeAlerts: alerts.filter((a) => a.active).length,
    },
  };
}

export const describeLot = (l: { estimated_weight_kg: string | number; material: string }) => `${materialLabel(l.material)} · ${weight(l.estimated_weight_kg)}`;

/** Tonnes réemployées par mois (ventes + achats), et leur cumul, sur 12 mois — page Impact. */
export async function impactSeries(orgId: string) {
  const db = await getDb();
  const [sell, buy] = await Promise.all([monthly(orgId, "seller", db), monthly(orgId, "buyer", db)]);
  let acc = 0;
  return sell.map((s, i) => {
    const t = s.tonnes + buy[i].tonnes;
    acc += t;
    return { label: s.label, sold: s.tonnes, bought: buy[i].tonnes, cumul: acc };
  });
}
