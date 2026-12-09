import { NextResponse } from "next/server";
import { apiRoute } from "@/server/api-v1";
import { getDb } from "@/server/db";

export const GET = apiRoute(async (_req, org) => {
  const rows = await (await getDb()).query<Record<string, unknown>>(
    `select t.id, t.reference, t.lot_id, l.external_ref, t.status, t.lot_price_cents, t.seller_commission_cents, t.seller_net_cents,
            t.logistics, t.actual_weight_kg, t.paid_at, t.received_at, t.released_at
     from transactions t join lots l on l.id = t.lot_id where t.seller_org_id = $1 order by t.created_at desc limit 200`,
    [org.id],
  );
  return NextResponse.json({ data: rows.map((r) => ({ ...r, lot_price_cents: Number(r.lot_price_cents), seller_commission_cents: Number(r.seller_commission_cents), seller_net_cents: Number(r.seller_net_cents) })) });
}, { scope: "transactions:read" });
