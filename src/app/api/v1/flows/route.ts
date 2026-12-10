import { NextResponse } from "next/server";
import { apiRoute } from "@/server/api-v1";
import { listSellerFlows } from "@/server/flows";

/**
 * Flux récurrents de l'organisation (vendeur, chantier L) : ses propres données uniquement — régularité,
 * profil, prochain dépôt et prévision hebdomadaire (fourchette P10–P90). Aucun flux d'une autre organisation.
 */
export const GET = apiRoute(async (_req, org) => {
  const flows = await listSellerFlows(org.id);
  return NextResponse.json({
    data: flows.map((f) => ({
      id: f.id,
      label: f.label,
      material: f.material,
      status: f.status,
      visibility: f.visibility,
      declared: f.declared,
      demo: f.demo,
      lots: f.lots,
      followers: f.followers,
      forecast: f.forecast
        ? {
            computed_at: f.forecast.computed_at,
            method: f.forecast.level,
            model_version: f.forecast.model_version,
            regularity_score: f.forecast.regularity_score,
            category: f.forecast.category,
            profile: f.forecast.profile,
            insufficient: f.forecast.insufficient,
            next_deposit: f.forecast.next_deposit,
            weekly: f.forecast.weekly.map((w) => ({ week: w.week, p10_kg: Math.round(w.p10), p50_kg: Math.round(w.p50), p90_kg: Math.round(w.p90) })),
            anomalies: f.forecast.anomalies,
          }
        : null,
    })),
  });
});
