import { describe, expect, it } from "vitest";
import {
  compareWithRecycler,
  computeFees,
  lotTotalCents,
  priceWarning,
  subscriptionBreakEvenCents,
  suggestPricePerTonneCents,
} from "@/lib/pricing";

const ESSENTIEL = { buyerFeeRate: 0.06, sellerCommissionRate: 0.06, paymentFeeRate: 0.01 };
const ABONNE = { buyerFeeRate: 0.06, sellerCommissionRate: 0, paymentFeeRate: 0.01 };

describe("Commissions (tests chiffrés obligatoires)", () => {
  it("lot 1 000 € — vendeur Essentiel : acheteur 1 060 €, vendeur 940 €, plateforme 120 €", () => {
    const f = computeFees(100_000, ESSENTIEL);
    expect(f.buyerTotalCents).toBe(106_000);
    expect(f.sellerNetCents).toBe(94_000);
    expect(f.platformRevenueCents).toBe(12_000);
  });
  it("lot 1 000 € — vendeur abonné : acheteur 1 060 €, vendeur 1 000 €, plateforme 60 €", () => {
    const f = computeFees(100_000, ABONNE);
    expect(f.buyerTotalCents).toBe(106_000);
    expect(f.sellerNetCents).toBe(100_000);
    expect(f.platformRevenueCents).toBe(6_000);
  });
  it("frais de paiement suivis en interne (~1 %)", () => {
    expect(computeFees(100_000, ESSENTIEL).paymentFeeCents).toBe(1_060);
  });
  it("livraison refacturée au prix transporteur, sans marge", () => {
    const f = computeFees(100_000, ESSENTIEL, 8_500);
    expect(f.buyerTotalCents).toBe(114_500);
    expect(f.platformRevenueCents).toBe(12_000);
  });
  it("refuse un montant non entier", () => {
    expect(() => computeFees(10.5, ESSENTIEL)).toThrow();
  });
});

describe("Seuil d'amortissement Volume", () => {
  it("159 / 0,06 = 2 650 €/mois", () => {
    expect(subscriptionBreakEvenCents(15_900, 0.06)).toBe(265_000);
  });
});

describe("Exemple acier 20 t (§ 6.2)", () => {
  const c = compareWithRecycler(20, { min: 110, max: 190 }, { min: 300, max: 600 }, 0.06);
  it("ferrailleur 2 200 à 3 800 €", () => expect(c.recyclerCents).toEqual({ min: 220_000, max: 380_000 }));
  it("vente 6 000 à 12 000 €", () => expect(c.saleCents).toEqual({ min: 600_000, max: 1_200_000 }));
  it("commission 360 à 720 €", () => expect(c.commissionCents).toEqual({ min: 36_000, max: 72_000 }));
  it("net 5 640 à 11 280 €", () => expect(c.netCents).toEqual({ min: 564_000, max: 1_128_000 }));
  it("gain 3 440 à 7 480 €/an", () => expect(c.gainCents).toEqual({ min: 344_000, max: 748_000 }));
});

describe("Prix suggéré", () => {
  const acier = { newPriceMinEurT: 750, newPriceMaxEurT: 1000, recyclerPriceMinEurT: 110, recyclerPriceMaxEurT: 190 };
  const bounds = { defaultCoefficient: 0.5, minCoefficient: 0.4, maxCoefficient: 0.6 };
  it("milieu de fourchette × 50 % = 437,50 €/t", () => {
    expect(suggestPricePerTonneCents(acier, bounds)).toBe(43_750);
  });
  it("coefficient borné entre 40 % et 60 %", () => {
    expect(suggestPricePerTonneCents(acier, bounds, 0.9)).toBe(52_500);
    expect(suggestPricePerTonneCents(acier, bounds, 0.1)).toBe(35_000);
  });
  it("pas de prix sans référence", () => {
    expect(suggestPricePerTonneCents({ newPriceMinEurT: null, newPriceMaxEurT: null, recyclerPriceMinEurT: null, recyclerPriceMaxEurT: null }, bounds)).toBeNull();
  });
  it("avertit hors fourchette sans bloquer", () => {
    expect(priceWarning(80_000, acier, bounds)).toMatch(/supérieur/);
    expect(priceWarning(20_000, acier, bounds)).toMatch(/inférieur/);
    expect(priceWarning(43_750, acier, bounds)).toBeNull();
  });
  it("total d'un lot", () => {
    expect(lotTotalCents(2_500, 43_750)).toBe(109_375);
  });
});

import { maskContacts } from "@/lib/moderation";
describe("Masquage des coordonnées avant paiement", () => {
  it("masque e-mail, téléphone et lien", () => {
    const r = maskContacts("Appelez-moi au 06 12 34 56 78 ou jean@atelier.fr, voir www.atelier.fr");
    expect(r.masked).toBe(true);
    expect(r.text).not.toMatch(/06 12|jean@|www\./);
  });
  it("laisse un message normal intact", () => {
    expect(maskContacts("Les profilés font 3 m, 20 pièces.").masked).toBe(false);
  });
});
