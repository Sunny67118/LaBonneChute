import "server-only";
import { getDb, type Queryable } from "./db";
import { getEntitlements, getPricingGrid } from "./entitlements";
import { resolveEntitlements, type OrgEntitlementInput } from "@/lib/entitlements";
import { UserError } from "@/lib/errors";

/**
 * Accès aux prévisions (complément n° 4, N1) : réservé aux formules de `forecast_plans` (Connecté par défaut).
 * Contrôlé côté serveur partout : pages, actions, API, alertes, tâches planifiées. Une organisation sans le droit
 * ne reçoit jamais de données de prévision (pas un simple masquage visuel).
 */
export const FORECAST_ERROR_CODE = "forecast_not_in_plan";

export class ForecastAccessError extends UserError {
  code = FORECAST_ERROR_CODE;
  constructor() {
    super("Les prévisions d'approvisionnement sont incluses dans la formule Connecté. Voir /app/abonnement.");
  }
}

export async function canForecast(orgId: string, q?: Queryable): Promise<boolean> {
  return (await getEntitlements(orgId, q)).canForecast;
}

export async function requireForecast(orgId: string, q?: Queryable): Promise<void> {
  if (!(await canForecast(orgId, q))) throw new ForecastAccessError();
}

/** Organisations ayant le droit à l'instant `now` (une seule lecture de la grille ; pour les tâches planifiées). */
export async function forecastOrgIds(q?: Queryable, now = new Date()): Promise<Set<string>> {
  const db = q ?? (await getDb());
  const grid = await getPricingGrid(db);
  const rows = await db.query<OrgEntitlementInput & { id: string }>(
    `select id, plan, subscription_status, rse_option, subscription_trial_ends_at, grace_until, pending_plan, pending_plan_effective_at, current_period_end
     from organizations where plan <> 'essentiel' and status = 'active'`,
  );
  return new Set(rows.filter((r) => resolveEntitlements(r, grid, now).canForecast).map((r) => r.id));
}
