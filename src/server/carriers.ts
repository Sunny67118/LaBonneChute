import "server-only";
import type { Queryable } from "./db";
import { randomToken } from "./crypto";

/**
 * Interface « transporteur partenaire » (fournisseur abstrait).
 * Livraison facturée au prix du transporteur, SANS marge La Bonne Chute.
 * Implémentation fournie : DemoCarrier (tarif = forfait + €/km, tables `partner_carriers`).
 * Un vrai transporteur = une nouvelle classe implémentant CarrierProvider (voir ROADMAP.md).
 */
export interface CarrierQuote {
  carrierId: string | null;
  carrierName: string;
  costCents: number;
}

export interface CarrierProvider {
  quote(input: { distanceKm: number; weightKg: number; regionId: string | null }): Promise<CarrierQuote>;
  book(input: { quote: CarrierQuote; transactionId: string; pickupAddress: string | null; deliveryAddress: string | null }): Promise<{ trackingRef: string }>;
}

export class DemoCarrier implements CarrierProvider {
  constructor(private q: Queryable) {}

  async quote({ distanceKm, weightKg, regionId }: { distanceKm: number; weightKg: number; regionId: string | null }): Promise<CarrierQuote> {
    const c = await this.q.query<{ id: string; name: string; price_per_km_cents: number; base_price_cents: number }>(
      `select id, name, price_per_km_cents, base_price_cents from partner_carriers
       where active and (region_id = $1 or $1 is null or region_id is null) order by base_price_cents limit 1`,
      [regionId],
    );
    const carrier = c[0] ?? { id: null, name: "Transporteur de démonstration", price_per_km_cents: 150, base_price_cents: 4000 };
    // Supplément au-delà de 3 t (camion porteur) — tarif de démonstration, à remplacer par l'API du transporteur.
    const heavy = weightKg > 3000 ? 1.5 : 1;
    return {
      carrierId: carrier.id,
      carrierName: carrier.name,
      costCents: Math.round((carrier.base_price_cents + carrier.price_per_km_cents * Math.max(1, distanceKm)) * heavy),
    };
  }

  async book(): Promise<{ trackingRef: string }> {
    return { trackingRef: `DEMO-${randomToken(6).toUpperCase()}` };
  }
}

export const getCarrierProvider = (q: Queryable): CarrierProvider => new DemoCarrier(q);
