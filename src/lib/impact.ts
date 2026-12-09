/**
 * Calcul d'impact (ODD 12) — méthode prudente.
 * CO2 évité = tonnes réutilisées × facteur d'émission de la matière neuve − émissions du transport.
 * Si le facteur n'est pas renseigné : aucun chiffre CO2 (null), jamais d'estimation inventée.
 */

export interface ImpactLine {
  material: string;
  tonnes: number;
  distanceKm: number;
  /** kgCO2e par tonne de matière neuve, null = non renseigné */
  factorKgPerT: number | null;
}

export interface ImpactResult {
  tonnesReused: number;
  co2AvoidedKg: number | null;
  co2Note: string | null;
  avgDistanceKm: number | null;
  byMaterial: { material: string; tonnes: number; co2AvoidedKg: number | null }[];
}

export function co2AvoidedKg(tonnes: number, factorKgPerT: number | null, distanceKm: number, transportFactorKgPerTKm: number | null): number | null {
  if (factorKgPerT == null) return null;
  const transport = transportFactorKgPerTKm == null ? 0 : tonnes * distanceKm * transportFactorKgPerTKm;
  return Math.round((tonnes * factorKgPerT - transport) * 10) / 10;
}

export function computeImpact(lines: ImpactLine[], transportFactorKgPerTKm: number | null): ImpactResult {
  const byMat = new Map<string, { tonnes: number; co2: number | null; missing: boolean }>();
  let missing = false;
  let distWeighted = 0;
  let tonnesTotal = 0;
  for (const l of lines) {
    const co2 = co2AvoidedKg(l.tonnes, l.factorKgPerT, l.distanceKm, transportFactorKgPerTKm);
    const cur = byMat.get(l.material) ?? { tonnes: 0, co2: 0, missing: false };
    cur.tonnes += l.tonnes;
    if (co2 == null) {
      cur.missing = true;
      missing = true;
    } else cur.co2 = (cur.co2 ?? 0) + co2;
    byMat.set(l.material, cur);
    distWeighted += l.distanceKm * l.tonnes;
    tonnesTotal += l.tonnes;
  }
  const byMaterial = [...byMat.entries()].map(([material, v]) => ({
    material,
    tonnes: round3(v.tonnes),
    co2AvoidedKg: v.missing ? null : round1(v.co2 ?? 0),
  }));
  const co2Total = missing || lines.length === 0 ? null : round1(byMaterial.reduce((s, m) => s + (m.co2AvoidedKg ?? 0), 0));
  return {
    tonnesReused: round3(tonnesTotal),
    co2AvoidedKg: co2Total,
    co2Note: lines.length === 0 ? null : missing ? "CO2 non calculé : facteur d'émission non renseigné pour au moins une matière." : null,
    avgDistanceKm: tonnesTotal > 0 ? round1(distWeighted / tonnesTotal) : null,
    byMaterial,
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const round3 = (n: number) => Math.round(n * 1000) / 1000;
