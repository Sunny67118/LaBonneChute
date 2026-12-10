/**
 * Regroupement des lots en flux (chantier L1) : un flux = un vendeur × une famille × une désignation
 * (nuance, alliage, essence…) × une classe d'épaisseur. Règle simple et explicable, corrigeable par le vendeur.
 */
import type { Specs } from "@/lib/specs";

/** Classes d'épaisseur (mm) : assez larges pour regrouper des chutes d'une même fabrication. */
const THICKNESS_CLASSES: [number, string][] = [
  [3, "≤ 3 mm"],
  [10, "3–10 mm"],
  [30, "10–30 mm"],
  [Infinity, "> 30 mm"],
];

const DESIGNATION_KEYS = ["designation", "nuance", "alliage", "essence", "polymere", "type_panneau"];

export const normalizeDesignation = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9.]/g, "");

export function designationOf(lot: { spec_designation?: string | null; grade?: string | null; specs?: Specs | null }): string | null {
  if (lot.spec_designation) return lot.spec_designation;
  for (const k of DESIGNATION_KEYS) {
    const v = lot.specs?.[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return lot.grade?.trim() || null;
}

export function thicknessClass(specs: Specs | null | undefined): string | null {
  const e = specs?.epaisseur as unknown;
  let mm: number | null = null;
  if (typeof e === "number") mm = e;
  else if (e && typeof e === "object") {
    const r = e as { min?: number; max?: number };
    if (typeof r.max === "number" && typeof r.min === "number") mm = (r.min + r.max) / 2;
    else mm = r.max ?? r.min ?? null;
  }
  if (mm == null || !Number.isFinite(mm)) return null;
  return THICKNESS_CLASSES.find(([max]) => mm! <= max)![1];
}

export function specCluster(lot: { material: string; spec_designation?: string | null; grade?: string | null; specs?: Specs | null }): string {
  const d = designationOf(lot);
  return [lot.material, d ? normalizeDesignation(d) : "-", thicknessClass(lot.specs) ?? "-"].join("|");
}

export function clusterLabel(lot: { material: string; spec_designation?: string | null; grade?: string | null; specs?: Specs | null }, materialLabel: (m: string) => string): string {
  const d = designationOf(lot);
  const t = thicknessClass(lot.specs);
  return [materialLabel(lot.material), d, t].filter(Boolean).join(" · ");
}
