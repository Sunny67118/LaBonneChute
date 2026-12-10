import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { authenticateApiKey, type ApiOrg } from "./api-keys";
import { rateLimit } from "./rate-limit";
import { toMessage } from "./action-utils";
import { getDb } from "./db";
import { SpecError } from "./specs";

export type Handler = (req: NextRequest, org: ApiOrg) => Promise<NextResponse>;

/** Enveloppe commune de l'API publique : clé Bearer, droit « Connecté », limitation de débit, erreurs JSON. */
export function apiRoute(handler: Handler, opts: { scope?: string } = {}) {
  return async (req: NextRequest) => {
    const org = await authenticateApiKey(req.headers.get("authorization"));
    if (!org) return NextResponse.json({ error: { code: "unauthorized", message: "Clé API invalide, révoquée, ou formule Connecté inactive." } }, { status: 401 });
    const done = async (res: NextResponse) => {
      // Journal des appels (sans corps ni en-têtes : aucune donnée sensible).
      const db = await getDb();
      await db.query("insert into api_request_log(api_key_id, organization_id, method, path, status) values ($1,$2,$3,$4,$5)", [org.key_id, org.id, req.method, new URL(req.url).pathname, res.status]).catch(() => null);
      return res;
    };
    const scope = opts.scope ?? (req.method === "GET" ? "lots:read" : "lots:write");
    if (!org.scopes.includes(scope)) return done(NextResponse.json({ error: { code: "forbidden", message: `Portée « ${scope} » absente de cette clé.` } }, { status: 403 }));
    // Limitation par clé et par organisation.
    if (!(await rateLimit(`api:key:${org.key_id}`, 120, 60)) || !(await rateLimit(`api:${org.id}`, 300, 60)))
      return done(NextResponse.json({ error: { code: "rate_limited", message: "Limite atteinte (120 requêtes / minute par clé)." } }, { status: 429 }));
    try {
      return done(await handler(req, org));
    } catch (e) {
      // Fiche technique : chaque champ en défaut est détaillé (mêmes messages que le formulaire et l'import Excel).
      const details = e instanceof SpecError ? { fields: e.issues.map((i) => ({ key: `specs.${i.key}`, message: i.message })) } : {};
      return done(NextResponse.json({ error: { code: e instanceof SpecError ? "invalid_specs" : "invalid_request", message: toMessage(e), ...details } }, { status: 400 }));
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
  specs: l.specs ?? {},
  spec_provenance: l.spec_provenance ?? {},
  spec_version: l.spec_version ?? null,
  completeness: l.completeness ?? null,
  spec_label: l.spec_label ?? null,
  source_lot_id: l.source_lot_id ?? null,
  available_from: l.available_from ?? null,
  published_at: l.published_at,
  expires_at: l.expires_at,
  created_at: l.created_at,
});
