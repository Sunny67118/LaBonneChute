/**
 * Règles de copie pour « Remettre en vente » (chantier M2), sans accès base : testables unitairement.
 * - Repris : famille, nuance, fiche technique, description, conditionnement, adresse, conditions.
 * - Repris mais « à confirmer » : photos, quantité / poids, prix, documents joints.
 * - Redemandé : déclaration de non-dangerosité, qualification si « à confirmer », dates, statut, identifiant.
 * - Jamais copié : poids réel, transactions, messages, avis, snapshots, documents générés, identifiants Stripe.
 */

/** Champs de traçabilité propres à un lot physique : vidés à chaque duplication. */
export const NEVER_COPIED_SPEC_KEYS = ["numero_lot", "numero_coulee", "date_mesure_humidite"];

export type RepublishCheck = "photos" | "quantity" | "price" | "documents";
export const CHECK_LABELS: Record<RepublishCheck, string> = {
  photos: "Photos confirmées pour ce lot",
  quantity: "Quantité et poids confirmés",
  price: "Prix confirmé",
  documents: "Documents joints confirmés ou retirés",
};

export interface RepublishChecks {
  photos: boolean;
  quantity: boolean;
  price: boolean;
  documents: boolean;
  previous?: { weight_kg?: number; price_per_t_cents?: number; source_reference?: string };
  /** Valeurs de la fiche d'origine non reprises car invalides selon les définitions actuelles. */
  spec_drift?: { key: string; message: string }[];
}

export interface SourceLot {
  reference: string;
  title: string;
  material: string;
  form: string | null;
  grade: string | null;
  condition: string;
  dimensions: string | null;
  packaging: string | null;
  description: string | null;
  estimated_weight_kg: string | number;
  price_per_t_cents: string | number;
  legal_qualification: string;
  pickup_address: string | null;
  external_ref: string | null;
  specs?: Record<string, unknown> | null;
  spec_provenance?: Record<string, string> | null;
}

/** Entrée de `createLot` (brouillon) et points à confirmer, à partir du lot d'origine. */
export function republishInput(src: SourceLot, opts: { hasDocuments: boolean; overrides?: Record<string, unknown> }) {
  const specs = Object.fromEntries(Object.entries(src.specs ?? {}).filter(([k]) => !NEVER_COPIED_SPEC_KEYS.includes(k)));
  // Un certificat ne vaut pas pour un nouveau lot tant qu'il n'est pas reconfirmé : « certificat » → « déclaré ».
  const spec_provenance = Object.fromEntries(
    Object.entries(src.spec_provenance ?? {})
      .filter(([k]) => k in specs)
      .map(([k, p]) => [k, p === "certificat" ? "declare" : p]),
  );
  const checks: RepublishChecks = {
    photos: false,
    quantity: false,
    price: false,
    documents: !opts.hasDocuments,
    previous: { weight_kg: Number(src.estimated_weight_kg), price_per_t_cents: Number(src.price_per_t_cents), source_reference: src.reference },
  };
  const input: { material: string; condition: string; specs: Record<string, unknown>; spec_provenance: Record<string, string> } & Record<string, unknown> = {
    title: src.title,
    material: src.material,
    form: src.form,
    grade: src.grade,
    condition: src.condition,
    dimensions: src.dimensions,
    packaging: src.packaging,
    description: src.description,
    // Poids estimé repris comme valeur provisoire (à confirmer) ; le poids réel n'est jamais copié.
    estimated_weight_kg: Number(src.estimated_weight_kg),
    price_per_t_eur: Number(src.price_per_t_cents) / 100,
    // Une qualification décidée est reprise ; « à confirmer » reste à confirmer.
    legal_qualification: src.legal_qualification,
    pickup_address: src.pickup_address,
    external_ref: src.external_ref,
    specs,
    spec_provenance,
    publish: false,
    ...(opts.overrides ?? {}),
  };
  return { input, checks };
}

/** Points encore à confirmer (libellés), dans l'ordre d'affichage. */
export function pendingChecks(c: RepublishChecks | null | undefined): RepublishCheck[] {
  if (!c) return [];
  return (["photos", "quantity", "price", "documents"] as const).filter((k) => !c[k]);
}

/** Écart relatif entre deux prix (pour l'alerte « le prix de référence a changé de X % »). */
export function priceDelta(before: number, now: number): number | null {
  if (!(before > 0) || !(now > 0)) return null;
  return Math.round(((now - before) / before) * 100);
}

/** Lot achetable : publié et, s'il est programmé, date de disponibilité atteinte. */
export function isPurchasable(lot: { status: string; available_from?: string | Date | null }, now: Date = new Date()): boolean {
  if (lot.status !== "publie") return false;
  return !lot.available_from || new Date(lot.available_from).getTime() <= now.getTime();
}
