import "server-only";
import * as XLSX from "xlsx";
import { getDb } from "./db";
import { fetchPhotoUrls } from "./photos";
import { toMessage } from "./action-utils";
import { MATERIALS, materialLabel } from "@/lib/format";
import { createLot, missingForPublication } from "./lots";
import { hazardQuestionsFor, loadSpecRefs, type SpecRefs } from "./specs";
import { LEVEL_LABELS, defsFor, validateSpecs, type FieldDef, type Specs } from "@/lib/specs";
import { NEVER_COPIED_SPEC_KEYS } from "@/lib/republish";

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
  /** Ligne valide mais non publiable telle quelle (créée en brouillon « à compléter »). */
  warnings?: string[];
  input?: Record<string, unknown>;
}

// ---------------------------------------------------------------------------------------------
// Colonnes de fiche technique (K, « trois portes d'entrée ») : en-tête = clé du champ ou libellé,
// plages en <clé>_min / <clé>_max, composition en composition_<Élément>_min / _max, listes séparées par « ; ».
// ---------------------------------------------------------------------------------------------
const yes = (v: string) => ["oui", "o", "yes", "y", "vrai", "true", "1", "x"].includes(norm(v));
const no = (v: string) => ["non", "n", "no", "faux", "false", "0"].includes(norm(v));
const toNum = (v: string) => (v === "" ? undefined : Number(v.replace(/\s/g, "").replace(",", ".")));

export function specsFromRow(row: Record<string, string>, defs: FieldDef[]): Specs {
  const byHeader = new Map<string, string>();
  for (const [h, v] of Object.entries(row)) if (v !== "") byHeader.set(norm(h).replace(/\s+/g, "_"), v);
  const cell = (k: string) => byHeader.get(norm(k).replace(/\s+/g, "_"));
  const specs: Specs = {};
  for (const d of defs) {
    const direct = cell(d.key) ?? cell(d.label_fr);
    if (d.type === "range") {
      const min = cell(`${d.key}_min`), max = cell(`${d.key}_max`);
      if (min != null || max != null) specs[d.key] = { min: min != null ? toNum(min) : null, max: max != null ? toNum(max) : null };
      else if (direct != null) {
        const m = direct.match(/^\s*([\d.,]+)\s*(?:[-–à]|a)\s*([\d.,]+)\s*$/);
        specs[d.key] = m ? { min: toNum(m[1]), max: toNum(m[2]) } : { min: toNum(direct), max: toNum(direct) };
      }
    } else if (d.type === "composition") {
      const comp: Record<string, { min?: number | null; max?: number | null }> = {};
      for (const [h, v] of Object.entries(row)) {
        const m = h.trim().match(/^composition[_ ]([A-Z][a-z]?)[_ ](min|max)$/i);
        if (m && v !== "") {
          const el = m[1][0].toUpperCase() + m[1].slice(1).toLowerCase();
          comp[el] = { ...comp[el], [m[2].toLowerCase()]: toNum(v) };
        }
      }
      if (Object.keys(comp).length) specs[d.key] = comp;
    } else if (direct != null) {
      const opt = (x: string) => d.options.find((o) => norm(o.value) === norm(x) || norm(o.label) === norm(x))?.value ?? x.trim();
      if (d.type === "multi") specs[d.key] = direct.split(/[;|]/).map((x) => x.trim()).filter(Boolean).map(opt);
      else if (d.type === "enum") specs[d.key] = opt(direct);
      else if (d.type === "boolean") specs[d.key] = yes(direct) ? true : no(direct) ? false : direct;
      else if (d.type === "number" || d.type === "percent") specs[d.key] = toNum(direct);
      else specs[d.key] = direct;
    }
  }
  return specs;
}

/** Convertit une ligne (selon le mapping) en entrée de lot ; renvoie les erreurs en français. */
export function rowToLotInput(row: Record<string, string>, mapping: Mapping, refs?: SpecRefs): { input: Record<string, unknown> | null; errors: string[]; warnings: string[] } {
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
  if (errors.length) return { input: null, errors, warnings: [] };
  // Fiche technique : mêmes définitions et mêmes messages que le formulaire et l'API.
  let specs: Specs | undefined;
  const warnings: string[] = [];
  const nd = Object.entries(row).find(([h]) => ["non_dangereux", "non dangereux", "declaration_non_dangereux"].includes(norm(h)))?.[1] ?? "";
  const nonDangerous = nd ? yes(nd) : undefined;
  if (refs) {
    const defs = defsFor(refs.defs, material!, condition);
    specs = specsFromRow(row, defs);
    const v = validateSpecs(defs, specs, { enforceRequired: false });
    errors.push(...v.errors.map((e) => e.message));
    if (errors.length) return { input: null, errors, warnings: [] };
    const missing = missingForPublication(refs, { material: material!, condition, specs, non_dangerous: nonDangerous });
    if (missing.length) warnings.push(`Créé en brouillon à compléter : ${missing.slice(0, 6).join(", ")}${missing.length > 6 ? ` (+${missing.length - 6})` : ""}`);
  }
  return {
    warnings,
    input: {
      specs,
      non_dangerous: nonDangerous,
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

export function previewRows(rows: Record<string, string>[], mapping: Mapping, refs?: SpecRefs): RowResult[] {
  return rows.map((r, i) => {
    const { input, errors, warnings } = rowToLotInput(r, mapping, refs);
    return { line: i + 2, ok: errors.length === 0, errors, warnings, input: input ?? undefined };
  });
}

/**
 * Import : « tout ou rien » (transaction unique, annulée à la première erreur) ou « lignes valides seulement ».
 */
export async function commitImport(orgId: string, filename: string, rows: Record<string, string>[], mapping: Mapping, mode: "all_or_nothing" | "valid_only", source: "excel" | "api" = "excel") {
  const db = await getDb();
  const preview = previewRows(rows, mapping, await loadSpecRefs());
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
        const lot = await createLot(orgId, input, { source, importBatchId: batch!.id, photoBuffers: photosByLine.get(p.line) ?? [], draftIfIncomplete: true }, q);
        // Fichier « mes lots précédents » : rattachement à la série d'origine (même organisation uniquement).
        const origin = rows[p.line - 2]?.lot_origine?.trim();
        if (origin) await q.query("update lots set source_lot_id = (select id from lots where reference = $2 and seller_org_id = $3) where id = $1", [lot.id, origin, orgId]);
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

const BASE_COLUMNS = ["matiere", "forme", "etat", "poids_kg", "prix_eur_t", "conditionnement", "description", "reference_externe", "qualification", "photos", "non_dangereux"];

/** Colonnes de fiche d'une famille (plages et composition éclatées en min/max). */
export function specColumns(defs: FieldDef[], grades: SpecRefs["grades"], family: string): { col: string; def: FieldDef }[] {
  const out: { col: string; def: FieldDef }[] = [];
  for (const d of defs) {
    if (d.type === "range") out.push({ col: `${d.key}_min`, def: d }, { col: `${d.key}_max`, def: d });
    else if (d.type === "composition") {
      const els = [...new Set(grades.filter((g) => g.family === family).flatMap((g) => Object.keys(g.composition)))];
      for (const el of els.length ? els : ["C", "Mn"]) out.push({ col: `composition_${el}_min`, def: d }, { col: `composition_${el}_max`, def: d });
    } else out.push({ col: d.key, def: d });
  }
  return out;
}

/**
 * Modèle Excel. Sans famille : modèle générique historique. Avec famille : colonnes = champs de la famille,
 * feuille « Aide » (niveau, unité, format) et feuille « Listes » (valeurs autorisées) — SheetJS (édition
 * communautaire) n'écrit pas de validation de données : les listes sont fournies à côté (voir DECISIONS.md).
 */
export function templateWorkbook(family?: string, refs?: SpecRefs): Buffer {
  if (!family || !refs) return legacyTemplate();
  const defs = defsFor(refs.defs, family);
  const cols = specColumns(defs, refs.grades, family);
  const header = [...BASE_COLUMNS, ...cols.map((c) => c.col)];
  const example = [family, "", "chute propre", "", "", "", "", "", "à confirmer", "", "oui"];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([header, example]), "Lots");
  const fmt = (d: FieldDef) =>
    ({ number: "nombre", percent: "pourcentage (0 à 100)", range: "nombre (min / max)", enum: "une valeur de la feuille Listes", multi: "valeurs de la feuille Listes séparées par ;", boolean: "oui / non", date: "AAAA-MM-JJ", composition: "% massique (min / max)", text: "texte", autocomplete: "texte (nuance de référence conseillée)" })[d.type];
  const aide = [
    ["Colonne", "Champ", "Niveau", "Unité", "Format", "Aide"],
    ["matiere", "Matière", "Obligatoire", "", `code : ${family}`, materialLabel(family)],
    ["poids_kg", "Poids estimé", "Obligatoire", "kg", "nombre", ""],
    ["non_dangereux", "Déclaration de non-dangerosité", "Obligatoire pour publier", "", "oui / non", hazardQuestionsFor(refs, family).map((h) => h.question).join(" ")],
    ...cols.map((c) => [c.col, c.def.label_fr, LEVEL_LABELS[c.def.level], c.def.unit ?? "", fmt(c.def), c.def.help_fr ?? ""]),
    [],
    ["Une ligne sans photo, sans champ obligatoire ou sans déclaration de non-dangerosité est importée en brouillon « à compléter »."],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aide), "Aide");
  const lists = defs.filter((d) => d.options.length);
  const maxLen = Math.max(0, ...lists.map((d) => d.options.length));
  const listRows = [lists.map((d) => d.key), ...Array.from({ length: maxLen }, (_, i) => lists.map((d) => d.options[i]?.value ?? ""))];
  const nuances = refs.grades.filter((g) => g.family === family).map((g) => g.designation);
  if (nuances.length) {
    listRows[0].push("nuances_de_reference");
    for (let i = 0; i < nuances.length; i++) (listRows[i + 1] ??= lists.map(() => "")).push(nuances[i]);
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(listRows), "Listes");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

const CONDITION_TEXT: Record<string, string> = { neuf_non_utilise: "neuf", chute_propre: "chute propre", legerement_oxyde: "legerement oxyde", souille: "souille" };
const QUALIF_TEXT: Record<string, string> = { a_confirmer: "à confirmer", dechet: "déchet", sous_produit: "sous-produit" };

export interface ExportLot {
  reference: string;
  material: string;
  form: string | null;
  grade: string | null;
  condition: string;
  estimated_weight_kg: string;
  price_per_t_cents: string;
  packaging: string | null;
  description: string | null;
  external_ref: string | null;
  legal_qualification: string;
  specs: Record<string, unknown> | null;
}

/**
 * « Exporter mes lots précédents comme modèle » (M1) : une ligne par lot, fiche comprise, à ajuster puis réimporter.
 * Jamais exportés : poids réel, numéros de lot / coulée, date de mesure d'humidité, déclaration de non-dangerosité
 * (à renouveler), photos (à rejoindre par URL). La colonne lot_origine rattache le nouveau lot à sa série.
 */
export function exportLotsWorkbook(lots: ExportLot[], refs: SpecRefs): Buffer {
  const fams = [...new Set(lots.map((l) => l.material))];
  const cols: { col: string; def: FieldDef }[] = [];
  for (const f of fams) for (const c of specColumns(defsFor(refs.defs, f), refs.grades, f)) if (!cols.some((x) => x.col === c.col) && !NEVER_COPIED_SPEC_KEYS.includes(c.def.key)) cols.push(c);
  const header = ["lot_origine", ...BASE_COLUMNS.slice(0, 2), "nuance", ...BASE_COLUMNS.slice(2), ...cols.map((c) => c.col)];
  const cell = (l: ExportLot, c: { col: string; def: FieldDef }): string | number => {
    const v = l.specs?.[c.def.key];
    if (v == null) return "";
    if (c.def.type === "range") return ((v as { min?: number; max?: number })[c.col.endsWith("_min") ? "min" : "max"] ?? "") as number | "";
    if (c.def.type === "composition") {
      const m = c.col.match(/^composition_([A-Za-z]+)_(min|max)$/);
      return m ? (((v as Record<string, { min?: number; max?: number }>)[m[1]]?.[m[2] as "min" | "max"] ?? "") as number | "") : "";
    }
    if (Array.isArray(v)) return v.join(";");
    if (typeof v === "boolean") return v ? "oui" : "non";
    return v as string | number;
  };
  const rows = lots.map((l) => {
    const base: Record<string, string | number> = {
      lot_origine: l.reference,
      matiere: l.material,
      forme: l.form ?? "",
      nuance: l.grade ?? "",
      etat: CONDITION_TEXT[l.condition] ?? "",
      poids_kg: Number(l.estimated_weight_kg),
      prix_eur_t: Number(l.price_per_t_cents) / 100,
      conditionnement: l.packaging ?? "",
      description: l.description ?? "",
      reference_externe: l.external_ref ?? "",
      qualification: QUALIF_TEXT[l.legal_qualification] ?? "",
      photos: "",
      non_dangereux: "",
    };
    return header.map((h) => (h in base ? base[h] : cell(l, cols.find((c) => c.col === h)!)));
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([header, ...rows]), "Lots");
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ["Ajustez le poids (poids_kg) et le prix de chaque ligne, puis réimportez le fichier."],
      ["La déclaration de non-dangerosité (colonne non_dangereux) doit être renouvelée : sans « oui », le lot est importé en brouillon."],
      ["Ajoutez des photos (colonne photos, URL HTTPS) : sans photo, le lot est importé en brouillon."],
      ["Ne sont jamais repris : poids réel, numéros de lot ou de coulée, date de mesure d'humidité, certificats (à rejoindre au nouveau lot)."],
    ]),
    "Lisez-moi",
  );
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

function legacyTemplate(): Buffer {
  const ws = XLSX.utils.aoa_to_sheet([
    ["matiere", "forme", "nuance", "etat", "poids_kg", "prix_eur_t", "dimensions", "conditionnement", "description", "reference_externe", "qualification", "photos"],
    ["acier", "profilé", "S235", "chute propre", 1200, 420, "1 à 3 m", "Palette filmée", "Chutes de débit semaine 12", "ART-4521", "à confirmer", ""],
    ["bois", "panneau", "chêne", "chute propre", 600, 150, "40×60 cm", "Palette", "", "ART-8810", "sous-produit", ""],
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Chutes");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
