import "server-only";
import { getDb } from "./db";
import { randomToken, sha256 } from "./crypto";
import { getEntitlements } from "./entitlements";
import type { PlanCode } from "@/lib/pricing";

/** Clés API par organisation : seule l'empreinte SHA-256 est stockée ; la clé n'est affichée qu'une fois. */
export async function createApiKey(orgId: string, name: string) {
  const db = await getDb();
  const key = `lbc_live_${randomToken(24)}`;
  await db.query("insert into api_keys(organization_id, name, prefix, key_hash) values ($1,$2,$3,$4)", [orgId, name, key.slice(0, 14), sha256(key)]);
  return key;
}

export async function revokeApiKey(orgId: string, id: string) {
  const db = await getDb();
  await db.query("update api_keys set revoked_at = now(), updated_at = now() where id = $1 and organization_id = $2", [id, orgId]);
}

export interface ApiOrg {
  id: string;
  name: string;
  plan: PlanCode;
  subscription_status: string;
  rse_option: boolean;
  status: string;
  key_id: string;
  scopes: string[];
}

export async function authenticateApiKey(header: string | null): Promise<ApiOrg | null> {
  if (!header?.startsWith("Bearer ")) return null;
  const key = header.slice(7).trim();
  const db = await getDb();
  const org = await db.one<ApiOrg>(
    `select o.id, o.name, o.plan, o.subscription_status, o.rse_option, o.status, k.id as key_id, k.scopes
     from api_keys k join organizations o on o.id = k.organization_id where k.key_hash = $1 and k.revoked_at is null`,
    [sha256(key)],
  );
  if (!org || org.status !== "active") return null;
  // Formule descendue : les clés sont suspendues (pas supprimées) et se réactivent à la remontée.
  if (!(await getEntitlements(org.id, db)).canApiErp) return null;
  await db.query("update api_keys set last_used_at = now() where id = $1", [org.key_id]);
  return org;
}
