import { NextResponse } from "next/server";
import { apiRoute } from "@/server/api-v1";
import { commitImport, parseSpreadsheet, suggestMapping, TARGET_FIELDS, type Mapping } from "@/server/importer";

/**
 * Connecteur de référence générique : l'ERP/MES pousse un lot de chutes en JSON (tableau d'objets
 * avec les colonnes du modèle) ou en CSV (text/csv). Mode : ?mode=valid_only (défaut) ou all_or_nothing.
 */
export const POST = apiRoute(async (req, org) => {
  const type = req.headers.get("content-type") ?? "";
  let rows: Record<string, string>[];
  let mapping: Mapping;
  if (type.includes("text/csv")) {
    const parsed = parseSpreadsheet(Buffer.from(await req.text(), "utf8"), "push.csv");
    rows = parsed.rows;
    mapping = suggestMapping(parsed.headers);
  } else {
    const body = await req.json();
    const arr = Array.isArray(body) ? body : body?.lots;
    if (!Array.isArray(arr)) throw new Error("Tableau « lots » attendu.");
    rows = arr.slice(0, 2000).map((o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v ?? "")])));
    mapping = Object.fromEntries(TARGET_FIELDS.map((f) => [f.key, f.key]));
  }
  const mode = req.nextUrl.searchParams.get("mode") === "all_or_nothing" ? "all_or_nothing" : "valid_only";
  const r = await commitImport(org.id, "api-push", rows, mapping, mode, "api");
  return NextResponse.json({ imported: r.imported, batch_id: r.batchId, errors: r.errors.map(({ line, errors }) => ({ line, errors })) }, { status: r.imported > 0 ? 201 : 422 });
});
