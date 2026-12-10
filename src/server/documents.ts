import "server-only";
import { getDb, type Queryable } from "./db";
import { sha256 } from "./crypto";
import { putFile } from "./storage";
import { PdfBuilder } from "./pdf";
import { getSettings } from "./settings";
import { conditionLabel, dateFr, eur, legalLabel, materialLabel, num, weight } from "@/lib/format";

/**
 * Documents automatiques : registre chronologique, certificat de cession, factures.
 * Numérotation séquentielle par type et par année (table document_counters, incrément atomique).
 * Chaque PDF est horodaté, haché (SHA-256) et stocké en privé (URL signées).
 */

export const LEGAL_WARNING =
  "Avertissement : la qualification « déchet » ou « sous-produit » d'une chute propre réutilisable doit être confirmée par un juriste. " +
  "Modèle de document à faire valider. La Bonne Chute est une place de marché (tiers de confiance numérique) : elle ne stocke, ne détient ni ne transporte la matière.";

const PREFIX: Record<string, string> = { registre: "REG", cession: "CES", facture: "FAC", certificat_rse: "RSE", bsd: "BSD" };

export async function nextNumber(kind: keyof typeof PREFIX, q: Queryable) {
  const year = new Date().getFullYear();
  const r = await q.query<{ value: number; year: number }>(
    `insert into document_counters(kind, year, value) values ($1, $2, 1)
     on conflict (kind) do update set value = case when document_counters.year = $2 then document_counters.value + 1 else 1 end, year = $2
     returning value, year`,
    [kind, year],
  );
  return `${PREFIX[kind]}-${r[0].year}-${String(r[0].value).padStart(6, "0")}`;
}

export async function storeDocument(
  q: Queryable,
  d: { kind: string; number: string; orgId: string | null; txId: string | null; bytes: Buffer; variant?: string },
) {
  const path = await putFile(`documents/${d.kind}`, d.bytes, "pdf", "application/pdf", q);
  const rows = await q.query<{ id: string }>(
    `insert into documents(kind, organization_id, transaction_id, number, storage_path, sha256, template_variant)
     values ($1,$2,$3,$4,$5,$6,$7) returning id`,
    [d.kind, d.orgId, d.txId, d.number, path, sha256(d.bytes), d.variant ?? null],
  );
  return rows[0].id;
}

interface TxFull {
  id: string;
  reference: string;
  lot_id: string;
  lot_reference: string;
  title: string;
  material: string;
  form: string | null;
  grade: string | null;
  spec_snapshot: { designation: string | null; version: number; completeness: number } | null;
  condition: string;
  legal_qualification: string;
  estimated_weight_kg: string;
  actual_weight_kg: string | null;
  price_per_t_cents: string;
  lot_price_cents: string;
  buyer_fee_cents: string;
  seller_commission_cents: string;
  seller_net_cents: string;
  delivery_cost_cents: string;
  buyer_total_cents: string;
  logistics: string;
  paid_at: string | null;
  received_at: string | null;
  payment_mode: string;
  pickup_address: string | null;
  seller_id: string;
  seller_name: string;
  seller_siret: string | null;
  seller_address: string | null;
  seller_city: string | null;
  buyer_id: string;
  buyer_name: string;
  buyer_siret: string | null;
  buyer_address: string | null;
  buyer_city: string | null;
}

export async function loadTxFull(txId: string, q: Queryable) {
  return (
    await q.query<TxFull>(
      `select t.*, l.reference as lot_reference, l.title, l.material, l.form, l.grade, l.condition, l.legal_qualification,
              l.estimated_weight_kg, l.price_per_t_cents, l.pickup_address,
              s.id as seller_id, s.name as seller_name, s.siret as seller_siret, s.address as seller_address, s.city as seller_city,
              b.id as buyer_id, b.name as buyer_name, b.siret as buyer_siret, b.address as buyer_address, b.city as buyer_city
       from transactions t join lots l on l.id = t.lot_id
       join organizations s on s.id = t.seller_org_id join organizations b on b.id = t.buyer_org_id
       where t.id = $1`,
      [txId],
    )
  )[0];
}

const footer = (num: string, kind: string) =>
  `${kind} n° ${num} — généré le ${dateFr(new Date(), true)} — Projet étudiant : modèle à faire valider par un juriste — vérifiez l'intégrité via l'empreinte SHA-256 enregistrée.`;

/** Certificat de cession — deux jeux de modèles : « déchet » et « sous-produit ». */
async function buildCession(t: TxFull, number: string) {
  const variant = t.legal_qualification === "sous_produit" ? "sous_produit" : "dechet";
  const b = await PdfBuilder.create(footer(number, "Certificat de cession"));
  b.title(variant === "sous_produit" ? "Certificat de cession de sous-produit" : "Certificat de cession de matière (déchet non dangereux)");
  b.text(`N° ${number} — Transaction ${t.reference} — Lot ${t.lot_reference}`, { color: "grey" });
  b.gap();
  b.subtitle("Cédant (vendeur)");
  b.kv([
    ["Raison sociale", t.seller_name],
    ["SIRET", t.seller_siret ?? "—"],
    ["Adresse", [t.seller_address, t.seller_city].filter(Boolean).join(", ") || "—"],
  ]);
  b.subtitle("Cessionnaire (acheteur)");
  b.kv([
    ["Raison sociale", t.buyer_name],
    ["SIRET", t.buyer_siret ?? "—"],
    ["Adresse", [t.buyer_address, t.buyer_city].filter(Boolean).join(", ") || "—"],
  ]);
  b.subtitle("Matière cédée");
  b.kv([
    ["Désignation", t.title],
    ["Matière / forme", `${materialLabel(t.material)}${t.form ? ` — ${t.form}` : ""}${(t.spec_snapshot?.designation ?? t.grade) ? ` — ${t.spec_snapshot?.designation ?? t.grade}` : ""}`],
    ["Fiche technique", t.spec_snapshot ? `Version ${t.spec_snapshot.version} figée à la commande (fiche renseignée à ${t.spec_snapshot.completeness} %)` : "—"],
    ["État", conditionLabel(t.condition)],
    ["Quantité estimée", weight(t.estimated_weight_kg)],
    ["Quantité réelle (pesée)", t.actual_weight_kg ? weight(t.actual_weight_kg) : "À compléter à la réception (la pesée fait foi)"],
    ["Qualification juridique", legalLabel(t.legal_qualification)],
    ["Destination", "Réemploi / réutilisation en production"],
  ]);
  b.subtitle("Conditions");
  b.kv([
    ["Prix de cession", `${eur(t.lot_price_cents)} HT (${eur(t.price_per_t_cents)} / t)`],
    ["Logistique", t.logistics === "enlevement" ? "Enlèvement direct par l'acheteur" : "Livraison par transporteur partenaire"],
    ["Date de paiement", dateFr(t.paid_at, true)],
    ["Date de réception", dateFr(t.received_at, true)],
    ["Lieu d'enlèvement", t.pickup_address ?? "—"],
  ]);
  b.gap();
  b.box(LEGAL_WARNING);
  if (variant === "dechet")
    b.text("Le cédant inscrit cette sortie dans son registre chronologique des déchets (conservation ≥ 3 ans). Le bordereau de suivi Trackdéchets est facultatif pour les déchets non dangereux.", { size: 8.5, color: "grey" });
  return { bytes: await b.bytes(), variant };
}

async function buildInvoice(t: TxFull, number: string, to: "acheteur" | "vendeur", vatRate: number, company: Record<string, string>) {
  const b = await PdfBuilder.create(footer(number, "Facture"));
  b.title("Facture");
  b.text(`N° ${number} — Date : ${dateFr(new Date())} — Transaction ${t.reference}`, { color: "grey" });
  b.gap();
  b.subtitle("Émetteur");
  b.kv([
    ["Société", company.name],
    ["Adresse", company.address],
    ["SIRET", company.siret],
    ["N° TVA", company.vat_number],
  ]);
  b.subtitle("Client");
  b.kv([
    ["Raison sociale", to === "acheteur" ? t.buyer_name : t.seller_name],
    ["SIRET", (to === "acheteur" ? t.buyer_siret : t.seller_siret) ?? "—"],
    ["Adresse", (to === "acheteur" ? [t.buyer_address, t.buyer_city] : [t.seller_address, t.seller_city]).filter(Boolean).join(", ") || "—"],
  ]);
  const ht = Number(to === "acheteur" ? t.buyer_fee_cents : t.seller_commission_cents);
  const label = to === "acheteur" ? "Frais de service La Bonne Chute (paiement sécurisé, documents, certificat)" : "Commission vendeur La Bonne Chute (formule Essentiel)";
  // Les frais sont exprimés TTC dans la grille ; on ventile HT / TVA (paramétrable).
  const htNet = Math.round(ht / (1 + vatRate));
  const vat = ht - htNet;
  b.subtitle("Détail");
  b.table(["Désignation", "Montant HT", "TVA", "Total TTC"], [[label, eur(htNet), `${eur(vat)} (${num(vatRate * 100, 1)} %)`, eur(ht)]], [270, 80, 90, 55]);
  b.gap();
  b.subtitle("Récapitulatif de la transaction (pour information)");
  b.kv([
    ["Lot", `${t.lot_reference} — ${t.title}${t.spec_snapshot?.designation ? ` — ${t.spec_snapshot.designation}` : ""}${t.spec_snapshot ? ` (fiche technique v${t.spec_snapshot.version})` : ""}`],
    ["Prix du lot (payé au vendeur)", eur(t.lot_price_cents)],
    ["Frais de service acheteur", eur(t.buyer_fee_cents)],
    ["Livraison (prix transporteur, sans marge)", eur(t.delivery_cost_cents)],
    ["Total payé par l'acheteur", eur(t.buyer_total_cents)],
    ["Commission vendeur", eur(t.seller_commission_cents)],
    ["Net reversé au vendeur", eur(t.seller_net_cents)],
    ["Mode de paiement", t.payment_mode === "stripe" ? "Paiement sécurisé Stripe (fonds retenus jusqu'à réception)" : "PAIEMENT SIMULÉ (démonstration)"],
  ]);
  b.gap();
  b.text("Conditions : facture acquittée à la date du paiement. Pas d'escompte pour paiement anticipé. En cas de retard : pénalités au taux légal et indemnité forfaitaire de 40 € pour frais de recouvrement (art. L441-10 C. com.). Mentions à faire valider (projet étudiant).", { size: 8, color: "grey" });
  return b.bytes();
}

/** Génère registre + cession + facture(s) pour une transaction payée. Idempotent par type. */
export async function generateTransactionDocuments(txId: string, q?: Queryable) {
  const db = q ?? (await getDb());
  const t = await loadTxFull(txId, db);
  if (!t) throw new Error("Transaction introuvable");
  const existing = new Set(
    (await db.query<{ kind: string; organization_id: string }>("select kind, organization_id from documents where transaction_id = $1", [txId])).map(
      (d) => `${d.kind}:${d.organization_id}`,
    ),
  );
  const settings = await getSettings(db);
  const vatRate = Number(settings.vat_rate);
  const company = settings.company_legal as Record<string, string>;

  // 1. Registre chronologique (vendeur)
  const hasRegistry = await db.one("select 1 from registry_entries where transaction_id = $1", [txId]);
  if (!hasRegistry) {
    await db.query(
      `insert into registry_entries(organization_id, transaction_id, entry_date, waste_description, quantity_kg, destination_name,
        destination_siret, destination_address, legal_qualification, carrier)
       values ($1,$2, current_date, $3, $4, $5, $6, $7, $8, $9)`,
      [
        t.seller_id,
        txId,
        `${materialLabel(t.material)}${t.form ? ` — ${t.form}` : ""} (${conditionLabel(t.condition)}) — lot ${t.lot_reference}`,
        Number(t.actual_weight_kg ?? t.estimated_weight_kg),
        t.buyer_name,
        t.buyer_siret,
        [t.buyer_address, t.buyer_city].filter(Boolean).join(", "),
        t.legal_qualification,
        t.logistics === "enlevement" ? `Enlèvement par ${t.buyer_name}` : "Transporteur partenaire",
      ],
    );
  }
  // 2. Certificat de cession
  if (!existing.has(`cession:${t.seller_id}`)) {
    const number = await nextNumber("cession", db);
    const { bytes, variant } = await buildCession(t, number);
    await storeDocument(db, { kind: "cession", number, orgId: t.seller_id, txId, bytes, variant });
  }
  // 3. Factures : frais de service (acheteur) et commission (vendeur Essentiel)
  if (!existing.has(`facture:${t.buyer_id}`) && Number(t.buyer_fee_cents) > 0) {
    const number = await nextNumber("facture", db);
    await storeDocument(db, { kind: "facture", number, orgId: t.buyer_id, txId, bytes: await buildInvoice(t, number, "acheteur", vatRate, company) });
  }
  if (!existing.has(`facture:${t.seller_id}`) && Number(t.seller_commission_cents) > 0) {
    const number = await nextNumber("facture", db);
    await storeDocument(db, { kind: "facture", number, orgId: t.seller_id, txId, bytes: await buildInvoice(t, number, "vendeur", vatRate, company) });
  }
}

/** Régénère le certificat de cession avec le poids réel après réception. */
export async function regenerateCessionWithActualWeight(txId: string, q: Queryable) {
  const t = await loadTxFull(txId, q);
  if (!t) return;
  const number = await nextNumber("cession", q);
  const { bytes, variant } = await buildCession(t, number);
  await storeDocument(q, { kind: "cession", number, orgId: t.seller_id, txId, bytes, variant: `${variant}_pesee` });
  await q.query("update registry_entries set quantity_kg = $2 where transaction_id = $1", [txId, Number(t.actual_weight_kg ?? t.estimated_weight_kg)]);
}

export interface RegistryRow {
  entry_date: string;
  waste_description: string;
  waste_code: string | null;
  quantity_kg: string;
  destination_name: string;
  destination_siret: string | null;
  destination_address: string | null;
  treatment: string;
  legal_qualification: string;
  carrier: string | null;
}

export async function loadRegistry(orgId: string, from: string, to: string) {
  const db = await getDb();
  return db.query<RegistryRow>(
    "select * from registry_entries where organization_id = $1 and entry_date between $2 and $3 order by entry_date, created_at",
    [orgId, from, to],
  );
}

export function registryCsv(rows: RegistryRow[]) {
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const head = ["Date", "Description", "Code déchet", "Quantité (kg)", "Destinataire", "SIRET destinataire", "Adresse destinataire", "Traitement", "Qualification", "Transport"];
  const body = rows.map((r) =>
    [r.entry_date, r.waste_description, r.waste_code, r.quantity_kg, r.destination_name, r.destination_siret, r.destination_address, r.treatment, legalLabel(r.legal_qualification), r.carrier]
      .map(esc)
      .join(";"),
  );
  return "﻿" + [head.map(esc).join(";"), ...body].join("\r\n");
}

export async function registryPdf(orgName: string, siret: string | null, from: string, to: string, rows: RegistryRow[]) {
  const b = await PdfBuilder.create(`Registre chronologique — ${orgName} — édité le ${dateFr(new Date(), true)} — à conserver au moins 3 ans`);
  b.title("Registre chronologique des déchets sortants");
  b.kv([
    ["Producteur", orgName],
    ["SIRET", siret ?? "—"],
    ["Période", `du ${dateFr(from)} au ${dateFr(to)}`],
    ["Nombre d'entrées", String(rows.length)],
    ["Total", weight(rows.reduce((s, r) => s + Number(r.quantity_kg), 0))],
  ]);
  b.gap();
  b.table(
    ["Date", "Description", "Qté", "Destinataire", "Qualif.", "Transport"],
    rows.map((r) => [dateFr(r.entry_date), r.waste_description, weight(r.quantity_kg), r.destination_name, legalLabel(r.legal_qualification), r.carrier ?? ""]),
    [55, 170, 50, 110, 60, 50],
  );
  b.gap();
  b.box("Tenue du registre : obligatoire pour tout producteur de déchets, conservation au moins 3 ans. Ce registre est généré à partir des transactions La Bonne Chute ; complétez-le avec vos autres flux. " + LEGAL_WARNING);
  return b.bytes();
}
