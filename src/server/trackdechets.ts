import "server-only";
import { getDb } from "./db";
import { log } from "./log";
import { audit } from "./notify";

/**
 * Connecteur Trackdéchets — FACULTATIF.
 * Pour des déchets non dangereux, le BSD n'est pas obligatoire : la plateforme ne le présente jamais comme tel.
 * Modes (TRACKDECHETS_MODE) :
 *  - "disabled" (défaut) : rien n'est transmis ;
 *  - "simulation" : un identifiant fictif est journalisé (démonstration) ;
 *  - "api" : réservé — l'appel GraphQL réel n'est pas implémenté (voir LIMITES.md / ROADMAP.md).
 */
export type TrackdechetsMode = "disabled" | "simulation" | "api";

export function trackdechetsMode(): TrackdechetsMode {
  const m = process.env.TRACKDECHETS_MODE;
  return m === "simulation" || m === "api" ? m : "disabled";
}

export async function declareTransaction(txId: string): Promise<{ mode: TrackdechetsMode; reference: string | null }> {
  const mode = trackdechetsMode();
  if (mode === "disabled") return { mode, reference: null };
  const db = await getDb();
  const row = await db.one<{ reference: string; legal_qualification: string; seller_org_id: string }>(
    "select t.reference, l.legal_qualification, t.seller_org_id from transactions t join lots l on l.id = t.lot_id where t.id = $1",
    [txId],
  );
  if (!row || row.legal_qualification === "sous_produit") return { mode, reference: null };
  if (mode === "api") {
    log.warn("trackdechets.api_not_implemented", { txId });
    return { mode, reference: null };
  }
  const reference = `SIMU-BSD-${row.reference}`;
  await audit("trackdechets.simulated", { orgId: row.seller_org_id, targetType: "transaction", targetId: txId, details: { reference } });
  return { mode, reference };
}
