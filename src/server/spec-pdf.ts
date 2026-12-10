import "server-only";
import QRCode from "qrcode";
import { PdfBuilder } from "./pdf";
import { loadSpecRefs } from "./specs";
import { appUrl } from "./stripe";
import type { Queryable } from "./db";
import { PROVENANCES, SECTIONS, SPEC_LABELS, defsFor, formatSpecValue, isFilled, type ProvenanceMap, type SpecLabel, type Specs } from "@/lib/specs";
import { conditionLabel, materialLabel, weight } from "@/lib/format";
import { docKindLabel } from "./lot-documents";

/**
 * Fiche technique PDF (K8.2) : générée à la demande à partir de la version courante, ou d'une version
 * figée (snapshot d'une transaction). QR de vérification vers la page du lot, version et date.
 */
export async function specSheetPdf(lotId: string, q: Queryable, opts: { version?: number } = {}) {
  const lot = await q.one<{
    id: string; reference: string; title: string; material: string; form: string | null; condition: string; estimated_weight_kg: string; spec_version: number;
    specs: Specs; spec_provenance: ProvenanceMap; completeness: number; spec_label: SpecLabel; spec_designation: string | null; seller_name: string; city: string | null;
  }>(
    `select l.id, l.reference, l.title, l.material, l.form, l.condition, l.estimated_weight_kg, l.spec_version, l.specs, l.spec_provenance, l.completeness,
            l.spec_label, l.spec_designation, o.name as seller_name, o.city
     from lots l join organizations o on o.id = l.seller_org_id where l.id = $1 and l.status <> 'brouillon'`,
    [lotId],
  );
  if (!lot) return null;
  let { specs, spec_provenance: prov, completeness, spec_label: label, spec_version: version } = lot;
  if (opts.version && opts.version !== lot.spec_version) {
    const v = await q.one<{ specs: Specs; spec_provenance: ProvenanceMap; completeness: number; spec_label: SpecLabel; version: number }>(
      "select specs, spec_provenance, completeness, spec_label, version from lot_spec_versions where lot_id = $1 and version = $2",
      [lotId, opts.version],
    );
    if (v) ({ specs, spec_provenance: prov, completeness, spec_label: label, version } = v);
  }
  const refs = await loadSpecRefs(q);
  const defs = defsFor(refs.defs, lot.material, lot.condition);
  const docs = await q.query<{ kind: string; filename: string; demo: boolean }>("select kind, filename, demo from lot_documents where lot_id = $1 and confirmed order by created_at", [lotId]);
  const url = `${appUrl()}/catalogue/${lot.id}?v=${version}`;
  const b = await PdfBuilder.create(`Fiche technique ${lot.reference} — version ${version} — générée le ${new Date().toLocaleDateString("fr-FR")} — informations du vendeur, sous sa responsabilité`);
  const qr = await b.doc.embedPng(await QRCode.toBuffer(url, { margin: 1, width: 240 }));
  b.page.drawImage(qr, { x: b.width - b.margin - 80, y: b.height - 160, width: 80, height: 80 });
  b.title("Fiche technique matière", 17);
  b.kv([
    ["Lot", `${lot.reference} — ${lot.title}`],
    ["Matière", `${materialLabel(lot.material)}${lot.spec_designation ? ` — ${lot.spec_designation}` : ""}`],
    ["Forme / état", `${lot.form ?? "—"} — ${conditionLabel(lot.condition)}`],
    ["Poids estimé", `${weight(lot.estimated_weight_kg)} (la pesée à la réception fait foi)`],
    ["Vendeur", `${lot.seller_name}${lot.city ? `, ${lot.city}` : ""}`],
    ["Fiche", `${SPEC_LABELS[label]} — renseignée à ${completeness} % — version ${version}`],
    ["Vérifier en ligne", url],
  ], 120);
  for (const sec of SECTIONS) {
    const rows = defs.filter((d) => d.section === sec.code && isFilled(specs[d.key]));
    if (!rows.length) continue;
    b.subtitle(sec.label);
    b.kv(
      rows.map((d) => {
        const p = d.sensitive ? prov[d.key] : undefined;
        return [d.label_fr, `${formatSpecValue(d, specs[d.key])}${p ? ` [${PROVENANCES[p].label}]` : ""}`];
      }),
      190,
    );
  }
  const missing = defs.filter((d) => !isFilled(specs[d.key]) && d.level !== "optional");
  if (missing.length) {
    b.subtitle("Non renseigné");
    b.text(missing.map((d) => d.label_fr).join(", "), { color: "grey" });
  }
  b.subtitle("Documents joints");
  b.text(docs.length ? docs.map((d) => `${docKindLabel(d.kind)} (${d.filename})${d.demo ? " — DOCUMENT DE DÉMONSTRATION" : ""}`).join("\n") : "Aucun document joint.");
  b.gap(6);
  b.box(
    "Les valeurs sont fournies par le vendeur, sous sa responsabilité. « Valeur normative, non mesurée » : plage typique de la norme pour la nuance déclarée, pas une mesure sur ce lot. « Estimé par l'IA » : proposition à confirmer. La fiche figée à l'achat sert de référence en cas de litige de conformité.",
  );
  return { bytes: await b.bytes(), filename: `fiche-${lot.reference}-v${version}.pdf` };
}
