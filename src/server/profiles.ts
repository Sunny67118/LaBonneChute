import "server-only";
import { getDb } from "./db";
import { impactLines } from "./impact-service";

/**
 * Profil PUBLIC d'une organisation. Liste blanche explicite des champs : jamais d'adresse exacte,
 * d'e-mail, de téléphone, de SIRET ni de coordonnées GPS (ville et région seulement).
 */
export interface PublicProfile {
  id: string;
  name: string;
  initials: string;
  verified: boolean;
  city: string | null;
  region: string | null;
  memberSince: string;
  canSell: boolean;
  canBuy: boolean;
  rating: number | null;
  ratingsCount: number;
  reviews: { score: number; comment: string; date: string; from: string }[];
  transactions: number;
  materialsSold: string[];
  materialsWanted: string[];
  tonnesReused: number;
  co2AvoidedKg: number | null;
  responseMinutes: number | null;
}

export const initialsOf = (name: string) =>
  name
    .replace(/\(.*?\)/g, "")
    .split(/[\s'’-]+/)
    .filter((w) => w.length > 1)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";

export async function getPublicProfile(orgId: string): Promise<PublicProfile | null> {
  if (!/^[0-9a-f-]{36}$/i.test(orgId)) return null;
  const db = await getDb();
  const o = await db.one<{ id: string; name: string; verified: boolean; city: string | null; region: string | null; created_at: string; can_sell: boolean; can_buy: boolean }>(
    `select o.id, o.name, o.verification_status = 'verified' as verified, o.city, r.name as region, o.created_at, o.can_sell, o.can_buy
     from organizations o left join regions r on r.id = o.region_id where o.id = $1 and o.status = 'active'`,
    [orgId],
  );
  if (!o) return null;
  const [rating, reviews, tx, sold, wanted, resp, impact] = await Promise.all([
    db.one<{ avg: number | null; n: number }>("select avg(score)::float8 as avg, count(*)::int as n from ratings where rated_org_id = $1", [orgId]),
    db.query<{ score: number; comment: string; created_at: string; city: string | null }>(
      `select r.score, r.comment, r.created_at, o.city from ratings r join organizations o on o.id = r.rater_org_id
       where r.rated_org_id = $1 and r.comment is not null and length(trim(r.comment)) > 0 order by r.created_at desc limit 5`,
      [orgId],
    ),
    db.one<{ n: number }>("select count(*)::int as n from transactions where (seller_org_id = $1 or buyer_org_id = $1) and status in ('receptionne','libere')", [orgId]),
    db.query<{ material: string }>("select distinct material from lots where seller_org_id = $1 and status in ('publie','vendu','expire')", [orgId]),
    db.query<{ material: string }>("select distinct material from buyer_alerts where organization_id = $1", [orgId]),
    // Délai moyen de réponse : premier message de l'organisation après un message de l'autre partie, dans le même fil.
    db.one<{ m: number | null }>(
      `select avg(extract(epoch from (r.created_at - q.created_at)) / 60)::float8 as m
       from messages q
       join lateral (select created_at from messages r where r.lot_id = q.lot_id and r.thread_buyer_org_id = q.thread_buyer_org_id
                     and r.sender_org_id = $1 and r.created_at > q.created_at order by r.created_at limit 1) r on true
       where q.sender_org_id <> $1 and (q.thread_buyer_org_id = $1 or exists (select 1 from lots l where l.id = q.lot_id and l.seller_org_id = $1))
         and q.created_at > now() - interval '180 days'`,
      [orgId],
    ),
    impactLines({ orgId, role: "any" }),
  ]);
  return {
    id: o.id,
    name: o.name,
    initials: initialsOf(o.name),
    verified: o.verified,
    city: o.city,
    region: o.region,
    memberSince: o.created_at,
    canSell: o.can_sell,
    canBuy: o.can_buy,
    rating: rating?.avg ?? null,
    ratingsCount: rating?.n ?? 0,
    // L'auteur d'un avis est désigné par sa ville uniquement (pas de nom d'entreprise tiers).
    reviews: reviews.map((r) => ({ score: r.score, comment: r.comment.slice(0, 400), date: r.created_at, from: r.city ? `Entreprise de ${r.city}` : "Entreprise cliente" })),
    transactions: tx?.n ?? 0,
    materialsSold: sold.map((m) => m.material),
    materialsWanted: wanted.map((m) => m.material),
    tonnesReused: Math.round(impact.impact.tonnesReused * 10) / 10,
    co2AvoidedKg: impact.impact.co2AvoidedKg == null ? null : Math.round(impact.impact.co2AvoidedKg),
    responseMinutes: resp?.m == null ? null : Math.round(resp.m),
  };
}
