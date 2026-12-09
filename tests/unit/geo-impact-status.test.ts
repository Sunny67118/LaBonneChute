import { describe, expect, it } from "vitest";
import { haversineKm, pointEastOf } from "@/lib/geo";
import { co2AvoidedKg, computeImpact } from "@/lib/impact";
import { addBusinessDays, canReleasePayment, canTransitionLot, canTransitionTx } from "@/lib/lot-status";
import { effectivePlan, hasFeature, rseLevel } from "@/lib/entitlements";

describe("Distance", () => {
  it("Strasbourg → Colmar ≈ 65 km", () => {
    const d = haversineKm(48.5734, 7.7521, 48.0794, 7.3585);
    expect(d).toBeGreaterThan(60);
    expect(d).toBeLessThan(70);
  });
  it("pointEastOf est cohérent avec haversine", () => {
    const p = pointEastOf(48.58, 7.75, 49);
    expect(haversineKm(48.58, 7.75, p.lat, p.lng)).toBeCloseTo(49, 3);
  });
});

describe("CO2 évité", () => {
  it("tonnes × facteur − transport", () => {
    expect(co2AvoidedKg(2, 1000, 30, 0.1)).toBe(1994);
  });
  it("pas de chiffre sans facteur renseigné", () => {
    expect(co2AvoidedKg(2, null, 30, 0.1)).toBeNull();
    const r = computeImpact([{ material: "acier", tonnes: 2, distanceKm: 30, factorKgPerT: null }], 0.1);
    expect(r.co2AvoidedKg).toBeNull();
    expect(r.co2Note).toMatch(/non calculé/);
    expect(r.tonnesReused).toBe(2);
  });
  it("agrège par matière et distance moyenne pondérée", () => {
    const r = computeImpact(
      [
        { material: "acier", tonnes: 1, distanceKm: 10, factorKgPerT: 100 },
        { material: "acier", tonnes: 3, distanceKm: 30, factorKgPerT: 100 },
      ],
      0,
    );
    expect(r.tonnesReused).toBe(4);
    expect(r.co2AvoidedKg).toBe(400);
    expect(r.avgDistanceKm).toBe(25);
  });
});

describe("Machine d'états", () => {
  it("un lot payé ne repasse pas en payé", () => {
    expect(canTransitionLot("paye", "paye")).toBe(false);
    expect(canTransitionTx("paye", "paye")).toBe(false);
  });
  it("brouillon → publié autorisé, clôturé → publié interdit", () => {
    expect(canTransitionLot("brouillon", "publie")).toBe(true);
    expect(canTransitionLot("cloture", "publie")).toBe(false);
  });
  it("pas de libération sans réception ni délai", () => {
    const now = new Date("2026-06-10T10:00:00Z");
    expect(canReleasePayment({ status: "paye", receivedAt: null, autoReleaseAt: new Date("2026-06-15"), hasOpenDispute: false, actualWeightKg: null }, now).ok).toBe(false);
  });
  it("libération après réception avec pesée", () => {
    expect(canReleasePayment({ status: "receptionne", receivedAt: new Date(), autoReleaseAt: null, hasOpenDispute: false, actualWeightKg: 1200 }).ok).toBe(true);
  });
  it("pas de libération sans poids réel", () => {
    expect(canReleasePayment({ status: "receptionne", receivedAt: new Date(), autoReleaseAt: null, hasOpenDispute: false, actualWeightKg: null }).ok).toBe(false);
  });
  it("libération automatique après délai sans litige", () => {
    const now = new Date("2026-06-20T10:00:00Z");
    expect(canReleasePayment({ status: "paye", receivedAt: null, autoReleaseAt: new Date("2026-06-15"), hasOpenDispute: false, actualWeightKg: null }, now).ok).toBe(true);
    expect(canReleasePayment({ status: "paye", receivedAt: null, autoReleaseAt: new Date("2026-06-15"), hasOpenDispute: true, actualWeightKg: null }, now).ok).toBe(false);
  });
  it("5 jours ouvrés à partir d'un vendredi = vendredi suivant", () => {
    const r = addBusinessDays(new Date("2026-06-05T12:00:00Z"), 5);
    expect(r.toISOString().slice(0, 10)).toBe("2026-06-12");
  });
});

describe("Droits par formule", () => {
  it("abonnement non actif → droits Essentiel", () => {
    expect(effectivePlan({ plan: "volume", subscription_status: "canceled" })).toBe("essentiel");
    expect(hasFeature({ plan: "volume", subscription_status: "active" }, "entry_excel")).toBe(true);
    expect(hasFeature({ plan: "volume", subscription_status: "active" }, "entry_api")).toBe(false);
  });
  it("option RSE complet seul pour Essentiel", () => {
    expect(rseLevel({ plan: "essentiel", rse_option: true })).toBe("complet");
    expect(rseLevel({ plan: "essentiel" })).toBe("simple");
  });
});
