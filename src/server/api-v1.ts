import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { authenticateApiKey, type ApiOrg } from "./api-keys";
import { rateLimit } from "./rate-limit";
import { toMessage } from "./action-utils";

export type Handler = (req: NextRequest, org: ApiOrg) => Promise<NextResponse>;

/** Enveloppe commune de l'API publique : clé Bearer, droit « Connecté », limitation de débit, erreurs JSON. */
export function apiRoute(handler: Handler) {
  return async (req: NextRequest) => {
    const org = await authenticateApiKey(req.headers.get("authorization"));
    if (!org) return NextResponse.json({ error: { code: "unauthorized", message: "Clé API invalide, révoquée, ou formule Connecté inactive." } }, { status: 401 });
    if (!(await rateLimit(`api:${org.id}`, 300, 60))) return NextResponse.json({ error: { code: "rate_limited", message: "300 requêtes / minute maximum." } }, { status: 429 });
    try {
      return await handler(req, org);
    } catch (e) {
      return NextResponse.json({ error: { code: "invalid_request", message: toMessage(e) } }, { status: 400 });
    }
  };
}

export const publicLot = (l: Record<string, unknown>) => ({
  id: l.id,
  reference: l.reference,
  external_ref: l.external_ref,
  title: l.title,
  material: l.material,
  form: l.form,
  grade: l.grade,
  condition: l.condition,
  estimated_weight_kg: Number(l.estimated_weight_kg),
  actual_weight_kg: l.actual_weight_kg == null ? null : Number(l.actual_weight_kg),
  price_per_t_cents: Number(l.price_per_t_cents),
  total_price_cents: Number(l.total_price_cents),
  status: l.status,
  legal_qualification: l.legal_qualification,
  source: l.source,
  published_at: l.published_at,
  expires_at: l.expires_at,
  created_at: l.created_at,
});
