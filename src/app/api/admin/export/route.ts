import { NextResponse, type NextRequest } from "next/server";
import { getCtx } from "@/server/auth";
import { getDb } from "@/server/db";
import { audit } from "@/server/notify";

const TABLES = ["organizations", "lots", "transactions", "disputes", "ratings", "prospects", "audit_log", "registry_entries", "documents", "impact_certificates", "buyer_alerts", "reference_prices", "emission_factors", "settings", "shipments", "matching_contacts", "import_batches", "regions", "partner_carriers"];
const HIDDEN = new Set(["password_hash", "key_hash", "secret", "token_hash", "original_body"]);

/** Export CSV de n'importe quelle table métier (admin uniquement). */
export async function GET(req: NextRequest) {
  const ctx = await getCtx();
  if (!ctx?.user.is_admin) return NextResponse.json({ error: "Réservé à l'équipe" }, { status: 403 });
  const table = req.nextUrl.searchParams.get("table") ?? "";
  if (!TABLES.includes(table)) return NextResponse.json({ error: "Table inconnue", tables: TABLES }, { status: 400 });
  const rows = await (await getDb()).query<Record<string, unknown>>(`select * from ${table} order by 1 limit 100000`);
  const cols = rows.length ? Object.keys(rows[0]).filter((c) => !HIDDEN.has(c)) : [];
  const esc = (v: unknown) => `"${(v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v)).replace(/"/g, '""')}"`;
  const csv = "﻿" + [cols.map(esc).join(";"), ...rows.map((r) => cols.map((c) => esc(r[c])).join(";"))].join("\r\n");
  await audit("admin.export", { userId: ctx.user.id, details: { table, rows: rows.length } });
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${table}.csv"` } });
}
