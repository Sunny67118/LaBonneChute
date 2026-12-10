import { NextResponse } from "next/server";
import { apiRoute } from "@/server/api-v1";
import { listSellerFlows } from "@/server/flows";
import { FORECAST_ERROR_CODE, canForecast } from "@/server/forecast-access";
import { appUrl } from "@/server/stripe";

/**
 * Flux récurrents de l'organisation (vendeur, chantier L) : ses propres données uniquement — fiabilité, profil,
 * nombre de dépôts. Les prévisions (prochain dépôt, fourchettes hebdomadaires) sont réservées aux formules qui y
 * ont droit (Connecté) : `?forecast=1` sans ce droit → 403 `forecast_not_in_plan`. Aucun flux d'une autre organisation.
 */
export const GET = apiRoute(async (req, org) => {
  const allowed = await canForecast(org.id);
  const wantsForecast = new URL(req.url).searchParams.get("forecast") === "1";
  if (wantsForecast && !allowed)
    return NextResponse.json(
      { error: { code: FORECAST_ERROR_CODE, message: "Les prévisions d'approvisionnement sont incluses dans la formule Connecté.", upgrade_url: `${appUrl()}/app/abonnement` } },
      { status: 403 },
    );
  const flows = await listSellerFlows(org.id);
  return NextResponse.json({
    forecast_included: allowed,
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
      regularity: f.forecast ? { score: f.forecast.regularity_score, category: f.forecast.category, profile: f.forecast.profile, deposits: f.forecast.n_deposits, insufficient: f.forecast.insufficient } : null,
      forecast:
        allowed && f.forecast && !f.forecast.insufficient
          ? {
              computed_at: f.forecast.computed_at,
              method: f.forecast.level,
              model_version: f.forecast.model_version,
              next_deposit: f.forecast.next_deposit,
              weekly: f.forecast.weekly.map((w) => ({ week: w.week, p10_kg: Math.round(w.p10), p50_kg: Math.round(w.p50), p90_kg: Math.round(w.p90) })),
              anomalies: f.forecast.anomalies,
            }
          : null,
    })),
  });
});
