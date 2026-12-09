import "server-only";
import * as XLSX from "xlsx";
import { getDb } from "./db";
import { createLot } from "./lots";
import { fetchPhotoUrls } from "./photos";
import { toMessage } from "./action-utils";
import { MATERIALS } from "@/lib/format";

/**
 * Import Excel / CSV (formule Volume) et connecteur générique (API).
 * Colonnes cibles : matiere, forme, nuance, etat, poids_kg, prix_eur_t, dimensions, conditionnement, description, reference_externe, qualification
 */
export const TARGET_FIELDS = [
  { key: "matiere", label: "Matière", required: true },
  { key: "poids_kg", label: "Poids (kg)", required: true },
  { key: "forme", label: "Forme" },
  { key: "nuance", label: "Nuance / essence" },
  { key: "etat", label: "État" },
  { key: "prix_eur_t", label: "Prix (€/t)" },
  { key: "dimensions", label: "Dimensions" },
  { key: "conditionnement", label: "Conditionnement" },
  { key: "description", label: "Description" },
  { key: "reference_externe", label: "Référence interne (ERP)" },
  { key: "qualification", label: "Qualification juridique" },
  { key: "photos", label: "Photos (URL, séparées par des espaces ou ;)" },
] as const;
export type TargetKey = (typeof TARGET_FIELDS)[number]["key"];
export type Mapping = Partial<Record<TargetKey, string>>;

const SYNONYMS: Record<TargetKey, string[]> = {
  matiere: ["matiere", "matière", "material", "materiau", "matériau", "type"],
  poids_kg: ["poids", "poids_kg", "poids (kg)", "kg", "masse", "weight", "quantite", "quantité"],
  forme: ["forme", "form", "format", "profil"],
  nuance: ["nuance", "essence", "grade", "qualite", "qualité"],
  etat: ["etat", "état", "condition"],
  prix_eur_t: ["prix", "prix_eur_t", "prix €/t", "prix/t", "price", "€/t"],
  dimensions: ["dimensions", "dim", "taille", "longueur"],
  conditionnement: ["conditionnement", "emballage", "packaging"],
  description: ["description", "commentaire", "remarque", "notes"],
  reference_externe: ["reference", "référence", "ref", "reference_externe", "code article", "id"],
  qualification: ["qualification", "statut juridique"],
  photos: ["photos", "photo", "photo_urls", "images", "url photo", "urls photos"],
};

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9€/ ()_]/g, "").trim();

/** Mapping assisté : propose une correspondance colonne → champ à partir des en-têtes. */
export function suggestMapping(headers: string[]): Mapping {
  const m: Mapping = {};
  for (const f of TARGET_FIELDS) {
    const h = headers.find((x) => SYNONYMS[f.key].some((s) => norm(x) === norm(s))) ?? headers.find((x) => SYNONYMS[f.key].some((s) => norm(x).includes(norm(s))));
    if (h && !Object.values(m).includes(h)) m[f.key] = h;
  }
  return m;
}

export function parseSpreadsheet(buf: Buffer, filename: string): { headers: string[]; rows: Record<string, string>[] } {
  const wb = filename.toLowerCase().endsWith(".csv") ? XLSX.read(buf.toString("utf8"), { type: "string", FS: buf.toString("utf8").split("\n")[0].includes(";") ? ";" : "," }) : XLSX.read(buf, { type: "buffer" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: "", raw: false });
  const headers = rows.length ? Object.keys(rows[0]) : [];
  return { headers, rows: rows.slice(0, 2000).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v ?? "").trim()]))) };
}

const MATERIAL_ALIASES: Record<string, string> = { acier: "acier", steel: "acier", fer: "acier", alu: "aluminium", aluminium: "aluminium", inox: "inox", "acier inoxydable": "inox", cuivre: "cuivre_laiton", laiton: "cuivre_laiton", "cuivre/laiton": "cuivre_laiton", bois: "bois", wood: "bois", plastique: "plastique", plastic: "plastique", pehd: "plastique", pp: "plastique", pvc: "plastique" };
const CONDITION_ALIASES: Record<string, string> = { neuf: "neuf_non_utilise", "neuf non utilise": "neuf_non_utilise", propre: "chute_propre", "chute propre": "chute_propre", oxyde: "legerement_oxyde", "legerement oxyde": "legerement_oxyde", souille: "souille", sale: "souille" };

export interface RowResult {
  line: number;
  ok: boolean;
  errors: string[];
  input?: Record<string, unknown>;
}

/** Convertit une ligne (selon le mapping) en entrée de lot ; renvoie les erreurs en français. */
export function rowToLotInput(row: Record<string, string>, mapping: Mapping): { input: Record<string, unknown> | null; errors: string[] } {
  const get = (k: TargetKey) => (mapping[k] ? (row[mapping[k]!] ?? "").trim() : "");
  const errors: string[] = [];
  const rawMat = norm(get("matiere"));
  const material = MATERIAL_ALIASES[rawMat] ?? (MATERIALS.some((m) => m.code === rawMat) ? rawMat : null);
  if (!material) errors.push(`Matière inconnue « ${get("matiere")} »`);
  const weight = Number(get("poids_kg").replace(/\s/g, "").replace(",", "."));
  if (!(weight > 0)) errors.push(`Poids invalide « ${get("poids_kg")} »`);
  const priceRaw = get("prix_eur_t").replace(/[€\s]/g, "").replace(",", ".");
  const price = priceRaw ? Number(priceRaw) : null;
  if (priceRaw && !(price! >= 0)) errors.push(`Prix invalide « ${get("prix_eur_t")} »`);
  const condRaw = norm(get("etat"));
  const condition = condRaw ? CONDITION_ALIASES[condRaw] : "chute_propre";
  if (condRaw && !condition) errors.push(`État inconnu « ${get("etat")} »`);
  const q = norm(get("qualification"));
  const legal = q.includes("sous") ? "sous_produit" : q.includes("dechet") ? "dechet" : "a_confirmer";
  if (errors.length) return { input: null, errors };
  return {
    input: {
      material,
      form: get("forme") || null,
      grade: get("nuance") || null,
      condition,
      estimated_weight_kg: weight,
      price_per_t_eur: price,
      dimensions: get("dimensions") || null,
      packaging: get("conditionnement") || null,
      description: get("description") || null,
      external_ref: get("reference_externe") || null,
      legal_qualification: legal,
      publish: true,
      photo_urls: get("photos") || null,
    },
    errors: [],
  };
}

export function previewRows(rows: Record<string, string>[], mapping: Mapping): RowResult[] {
  return rows.map((r, i) => {
    const { input, errors } = rowToLotInput(r, mapping);
    return { line: i + 2, ok: errors.length === 0, errors, input: input ?? undefined };
  });
}

/**
 * Import : « tout ou rien » (transaction unique, annulée à la première erreur) ou « lignes valides seulement ».
 */
export async function commitImport(orgId: string, filename: string, rows: Record<string, string>[], mapping: Mapping, mode: "all_or_nothing" | "valid_only", source: "excel" | "api" = "excel") {
  const db = await getDb();
  const preview = previewRows(rows, mapping);
  const invalid = preview.filter((p) => !p.ok);
  if (mode === "all_or_nothing" && invalid.length) return { imported: 0, drafts: 0, errors: invalid, batchId: null as string | null };
  // Photos par URL : téléchargées AVANT la transaction (réseau lent), une ligne sans photo est créée en brouillon.
  const photosByLine = new Map<number, { url: string; buf: Buffer }[]>();
  for (const p of preview.filter((x) => x.ok)) {
    try {
      photosByLine.set(p.line, await fetchPhotoUrls(p.input?.photo_urls));
    } catch (e) {
      p.ok = false;
      p.errors.push(toMessage(e));
      if (mode === "all_or_nothing") return { imported: 0, drafts: 0, errors: [...invalid, p], batchId: null as string | null };
      invalid.push(p);
    }
  }
  return db.tx(async (q) => {
    const batch = await q.one<{ id: string }>("insert into import_batches(organization_id, filename, mapping, total_rows) values ($1,$2,$3,$4) returning id", [orgId, filename, JSON.stringify(mapping), rows.length]);
    const errors: RowResult[] = [...invalid];
    let imported = 0;
    let drafts = 0;
    for (const p of preview.filter((x) => x.ok)) {
      try {
        const { photo_urls: _urls, ...input } = p.input ?? {};
        void _urls;
        const lot = await createLot(orgId, input, { source, importBatchId: batch!.id, photoBuffers: photosByLine.get(p.line) ?? [] }, q);
        imported++;
        if (lot.status === "brouillon") drafts++;
      } catch (e) {
        if (mode === "all_or_nothing") throw new Error(`Ligne ${p.line} : ${toMessage(e)}`);
        errors.push({ line: p.line, ok: false, errors: [toMessage(e)] });
      }
    }
    await q.query("update import_batches set imported_rows = $2, errors = $3, updated_at = now() where id = $1", [batch!.id, imported, JSON.stringify(errors.map((e) => ({ line: e.line, errors: e.errors })))]);
    return { imported, drafts, errors, batchId: batch!.id as string | null };
  });
}

export function templateWorkbook(): Buffer {
  const ws = XLSX.utils.aoa_to_sheet([
    ["matiere", "forme", "nuance", "etat", "poids_kg", "prix_eur_t", "dimensions", "conditionnement", "description", "reference_externe", "qualification", "photos"],
    ["acier", "profilé", "S235", "chute propre", 1200, 420, "1 à 3 m", "Palette filmée", "Chutes de débit semaine 12", "ART-4521", "à confirmer", ""],
    ["bois", "panneau", "chêne", "chute propre", 600, 150, "40×60 cm", "Palette", "", "ART-8810", "sous-produit", ""],
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Chutes");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
