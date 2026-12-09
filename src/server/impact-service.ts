import "server-only";
import { getDb, type Queryable } from "./db";
import { randomToken } from "./crypto";
import { getSettings } from "./settings";
import { nextNumber, storeDocument } from "./documents";
import { PdfBuilder } from "./pdf";
import { computeImpact, type ImpactLine } from "@/lib/impact";
import { getEntitlements } from "./entitlements";
import { dateFr, eur, materialLabel, num } from "@/lib/format";
import type { Org } from "./auth";

/** Transactions comptées dans l'impact : réceptionnées ou libérées (pas les remboursées). */
const COUNTED = "('receptionne','libere','rembourse_partiel')";

export async function impactLines(filter: { orgId?: string; role?: "seller" | "buyer" | "any"; from?: string; to?: string }, q?: Queryable) {
  const db = q ?? (await getDb());
  const params: unknown[] = [];
  const where = [`t.status in ${COUNTED}`];
  if (filter.orgId) {
    params.push(filter.orgId);
    if (filter.role === "seller") where.push(`t.seller_org_id = $${params.length}`);
    else if (filter.role === "buyer") where.push(`t.buyer_org_id = $${params.length}`);
    else where.push(`(t.seller_org_id = $${params.length} or t.buyer_org_id = $${params.length})`);
  }
  if (filter.from) {
    params.push(filter.from);
    where.push(`coalesce(t.received_at, t.paid_at) >= $${params.length}`);
  }
  if (filter.to) {
    params.push(filter.to);
    where.push(`coalesce(t.received_at, t.paid_at) < ($${params.length}::date + 1)`);
  }
  const rows = await db.query<{ material: string; kg: string; distance_km: string | null; factor: string | null; seller_net_cents: string }>(
    `select l.material, coalesce(t.actual_weight_kg, l.estimated_weight_kg) as kg, t.distance_km, ef.factor_kgco2e_per_t as factor, t.seller_net_cents
     from transactions t join lots l on l.id = t.lot_id left join emission_factors ef on ef.material = l.material
     where ${where.join(" and ")}`,
    params,
  );
  const settings = await getSettings(db);
  const transport = settings.transport_factor_kgco2e_per_tkm == null ? null : Number(settings.transport_factor_kgco2e_per_tkm);
  const lines: ImpactLine[] = rows.map((r) => ({
    material: r.material,
    tonnes: Number(r.kg) / 1000,
    distanceKm: Number(r.distance_km ?? 0),
    factorKgPerT: r.factor == null ? null : Number(r.factor),
  }));
  return { impact: computeImpact(lines, transport), revenueCents: rows.reduce((s, r) => s + Number(r.seller_net_cents), 0), count: rows.length, transport };
}

export const METHODOLOGY = [
  "Matière réutilisée (t) : somme des poids réels pesés à la réception (à défaut, poids estimé) des lots vendus via La Bonne Chute et réceptionnés.",
  "Émissions évitées (kg CO2e) = tonnes réutilisées × facteur d'émission de la matière neuve − émissions du transport (tonnes × km × facteur transport). Facteurs issus de la Base Empreinte de l'ADEME, saisis et datés par l'équipe ; s'ils ne sont pas renseignés, le CO2 n'est pas calculé.",
  "Limites : le gain n'est réel que si l'acheteur aurait sinon acheté de la matière neuve. Pour les métaux, une partie aurait été recyclée : le gain réel se mesure par rapport au recyclage et peut être inférieur. Ce document est un relevé d'impact : il n'ouvre droit à aucune compensation d'émissions et ne peut être ni vendu ni échangé.",
  "Cibles ODD 12 : 12.2 (gestion durable des ressources), 12.5 (réduction des déchets, réutilisation), 12.6 (inciter les entreprises à rendre compte).",
];

export async function generateImpactCertificate(org: Org, from: string, to: string, q?: Queryable) {
  const db = q ?? (await getDb());
  const level = (await getEntitlements(org, db)).rseLevel;
  const { impact, revenueCents, count } = await impactLines({ orgId: org.id, role: "any", from, to }, db);
  const publicId = `LBC-${randomToken(9).replace(/[-_]/g, "x").toUpperCase()}`;
  const number = await nextNumber("certificat_rse", db);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

  const b = await PdfBuilder.create(`Certificat d'impact n° ${number} — identifiant ${publicId} — vérification : ${appUrl}/verifier/${publicId}`);
  b.title(level === "complet" ? "Certificat d'impact RSE — rapport complet" : "Certificat d'impact RSE — simple");
  b.text(`N° ${number} — Identifiant de vérification : ${publicId}`, { color: "grey" });
  b.text(`Vérifiable publiquement : ${appUrl}/verifier/${publicId}`, { color: "grey", size: 8.5 });
  b.gap();
  b.kv([
    ["Organisation", org.name],
    ["SIRET", org.siret ?? "—"],
    ["Période", `du ${dateFr(from)} au ${dateFr(to)}`],
    ["Transactions comptées", String(count)],
  ]);
  b.subtitle("Indicateurs (ODD 12)");
  const rows: [string, string][] = [["Matière détournée de la benne et réutilisée", `${num(impact.tonnesReused, 3)} t`]];
  if (level === "complet") {
    rows.push(["Émissions évitées", impact.co2AvoidedKg == null ? "CO2 non calculé (facteur non renseigné)" : `${num(impact.co2AvoidedKg, 0)} kg CO2e`]);
    rows.push(["Distance moyenne vendeur <-> acheteur", impact.avgDistanceKm == null ? "—" : `${num(impact.avgDistanceKm, 1)} km`]);
    rows.push(["Revenus rendus (ventes nettes)", eur(revenueCents)]);
  }
  b.kv(rows, 230);
  b.subtitle("Détail par matière");
  b.table(
    level === "complet" ? ["Matière", "Tonnes réutilisées", "kg CO2e évités"] : ["Matière", "Tonnes réutilisées"],
    impact.byMaterial.map((m) =>
      level === "complet"
        ? [materialLabel(m.material), num(m.tonnes, 3), m.co2AvoidedKg == null ? "non calculé" : num(m.co2AvoidedKg, 0)]
        : [materialLabel(m.material), num(m.tonnes, 3)],
    ),
    level === "complet" ? [180, 140, 140] : [200, 200],
  );
  if (level === "complet") {
    b.gap();
    b.subtitle("Utilisation dans les appels d'offres et rapports RSE");
    b.text(
      `Sur la période, ${org.name} a ${impact.tonnesReused > 0 ? `permis la réutilisation de ${num(impact.tonnesReused, 2)} t de matière` : "été inscrite sur La Bonne Chute"} via des échanges locaux (distance moyenne ${impact.avgDistanceKm == null ? "—" : `${num(impact.avgDistanceKm, 0)} km`}), contribuant aux cibles 12.2, 12.5 et 12.6 des Objectifs de développement durable.`,
    );
  }
  b.gap();
  b.subtitle("Annexe — méthodologie et limites");
  for (const m of METHODOLOGY) b.text(`• ${m}`, { size: 8.5 });
  const bytes = await b.bytes();
  const docId = await storeDocument(db, { kind: "certificat_rse", number, orgId: org.id, txId: null, bytes, variant: level });
  await db.query(
    `insert into impact_certificates(public_id, organization_id, period_start, period_end, level, tonnes_reused, co2_avoided_kg, co2_note,
      avg_distance_km, revenue_cents, breakdown, document_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [
      publicId,
      org.id,
      from,
      to,
      level,
      impact.tonnesReused,
      level === "complet" ? impact.co2AvoidedKg : null,
      level === "complet" ? impact.co2Note : "Certificat simple : tonnes uniquement",
      impact.avgDistanceKm,
      level === "complet" ? revenueCents : null,
      JSON.stringify(impact.byMaterial),
      docId,
    ],
  );
  return publicId;
}
