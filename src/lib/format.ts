export const eur = (cents: number | bigint | string | null | undefined, opts: { decimals?: boolean } = {}) => {
  if (cents == null) return "—";
  const n = Number(cents) / 100;
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: opts.decimals === false ? 0 : 2,
    maximumFractionDigits: opts.decimals === false ? 0 : 2,
  }).format(n);
};

export const num = (n: number | string | null | undefined, digits = 0) =>
  n == null ? "—" : new Intl.NumberFormat("fr-FR", { maximumFractionDigits: digits }).format(Number(n));

export const kgToT = (kg: number | string) => Number(kg) / 1000;

export const weight = (kg: number | string | null | undefined) => {
  if (kg == null) return "—";
  const k = Number(kg);
  return k >= 1000 ? `${num(k / 1000, 2)} t` : `${num(k, 0)} kg`;
};

export const dateFr = (d: string | Date | null | undefined, withTime = false) => {
  if (!d) return "—";
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris",
    dateStyle: "medium",
    ...(withTime ? { timeStyle: "short" } : {}),
  }).format(new Date(d));
};

export const MATERIALS = [
  { code: "acier", label: "Acier" },
  { code: "aluminium", label: "Aluminium" },
  { code: "inox", label: "Inox" },
  { code: "cuivre_laiton", label: "Cuivre / laiton" },
  { code: "bois", label: "Bois" },
  { code: "plastique", label: "Plastique" },
  { code: "autre", label: "Autre" },
] as const;
export type MaterialCode = (typeof MATERIALS)[number]["code"];
export const materialLabel = (c: string) => MATERIALS.find((m) => m.code === c)?.label ?? c;

export const FORMS = ["profilé", "tôle", "barre", "plaque", "tube", "copeaux", "palette", "rouleau", "panneau", "granulés", "vrac", "surstock"] as const;

export const CONDITIONS = [
  { code: "neuf_non_utilise", label: "Neuf non utilisé" },
  { code: "chute_propre", label: "Chute propre" },
  { code: "legerement_oxyde", label: "Légèrement oxydé" },
  { code: "souille", label: "Souillé" },
] as const;
export const conditionLabel = (c: string) => CONDITIONS.find((x) => x.code === c)?.label ?? c;

export const LEGAL_QUALIFICATIONS = [
  { code: "a_confirmer", label: "À confirmer (juriste)" },
  { code: "dechet", label: "Déchet" },
  { code: "sous_produit", label: "Sous-produit" },
] as const;
export const legalLabel = (c: string) => LEGAL_QUALIFICATIONS.find((x) => x.code === c)?.label ?? c;
