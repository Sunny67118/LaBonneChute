import "server-only";
import { getDb, type Queryable } from "./db";
import { getPriceBounds } from "./settings";
import { getEntitlements } from "./entitlements";
import {
  compareWithRecycler,
  lotTotalCents,
  midpoint,
  priceWarning,
  suggestPricePerTonneCents,
  type PlanCode,
  type ReferencePrice,
} from "@/lib/pricing";

export interface RefPriceRow {
  id: string;
  material: string;
  form: string | null;
  new_price_min_eur_t: string | null;
  new_price_max_eur_t: string | null;
  recycler_price_min_eur_t: string | null;
  recycler_price_max_eur_t: string | null;
  warning: string | null;
  source: string | null;
  source_date: string | null;
  status: string;
}

const n = (v: string | null) => (v == null ? null : Number(v));

export function toReference(r: RefPriceRow | null): ReferencePrice {
  return {
    newPriceMinEurT: n(r?.new_price_min_eur_t ?? null),
    newPriceMaxEurT: n(r?.new_price_max_eur_t ?? null),
    recyclerPriceMinEurT: n(r?.recycler_price_min_eur_t ?? null),
    recyclerPriceMaxEurT: n(r?.recycler_price_max_eur_t ?? null),
    warning: r?.warning ?? null,
  };
}

export async function getReferencePrice(material: string, form?: string | null, q?: Queryable) {
  const db = q ?? (await getDb());
  return db.one<RefPriceRow>(
    `select * from reference_prices where material = $1 and (form = $2 or form is null)
     order by (form = $2) desc nulls last, updated_at desc limit 1`,
    [material, form ?? null],
  );
}

export interface PriceSuggestion {
  suggestedPerTonneCents: number | null;
  pricePerTonneCents: number | null;
  totalCents: number | null;
  warning: string | null;
  referenceWarning: string | null;
  referenceStatus: string | null;
  sellerCommissionRate: number;
  buyerFeeRate: number;
  /** Formule dont les droits s'appliquent */
  plan: PlanCode;
  comparison: ReturnType<typeof compareWithRecycler> | null;
  /** Prix du neuf (milieu de fourchette) en centimes/t — base du coefficient */
  coefficientBase: number | null;
}

/** Suggestion de prix + comparaison en direct « ferrailleur vs La Bonne Chute ». */
export async function suggestPrice(
  input: { material: string; form?: string | null; weightKg: number; pricePerTonneCents?: number | null; sellerOrgId: string },
  q?: Queryable,
): Promise<PriceSuggestion> {
  const refRow = await getReferencePrice(input.material, input.form, q);
  const ref = toReference(refRow);
  const bounds = await getPriceBounds(q);
  // Droits ACTUELS du vendeur, relus en base : le net affiché suit immédiatement un changement de formule.
  const rates = await getEntitlements(input.sellerOrgId, q);
  const suggested = suggestPricePerTonneCents(ref, bounds);
  const price = input.pricePerTonneCents ?? suggested;
  const tonnes = input.weightKg / 1000;
  let comparison = null;
  if (price != null && ref.recyclerPriceMinEurT != null && ref.recyclerPriceMaxEurT != null) {
    const p = price / 100;
    comparison = compareWithRecycler(tonnes, { min: ref.recyclerPriceMinEurT, max: ref.recyclerPriceMaxEurT }, { min: p, max: p }, rates.sellerCommissionRate);
  }
  return {
    suggestedPerTonneCents: suggested,
    pricePerTonneCents: price,
    totalCents: price == null ? null : lotTotalCents(input.weightKg, price),
    warning: price == null ? null : priceWarning(price, ref, bounds),
    referenceWarning: ref.warning ?? null,
    referenceStatus: refRow?.status ?? null,
    sellerCommissionRate: rates.sellerCommissionRate,
    plan: rates.plan,
    buyerFeeRate: rates.buyerFeeRate,
    comparison,
    coefficientBase: midpoint(ref.newPriceMinEurT, ref.newPriceMaxEurT) == null ? null : midpoint(ref.newPriceMinEurT, ref.newPriceMaxEurT)! * 100,
  };
}

export { midpoint };
