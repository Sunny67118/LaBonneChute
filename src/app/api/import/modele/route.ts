import { NextResponse, type NextRequest } from "next/server";
import { exportLotsWorkbook, templateWorkbook, type ExportLot } from "@/server/importer";
import { getCtx } from "@/server/auth";
import { getDb } from "@/server/db";
import { getEntitlements } from "@/server/entitlements";
import { loadSpecRefs } from "@/server/specs";
import { MATERIALS } from "@/lib/format";

/** Modèle d'import : générique, ou par famille (`?famille=acier`) avec les colonnes de la fiche technique. */
export async function GET(req: NextRequest) {
  // « Exporter mes lots précédents comme modèle » (formules Volume / Connecté).
  if (req.nextUrl.searchParams.get("depuis") === "mes-lots") {
    const ctx = await getCtx();
    if (!ctx?.org) return NextResponse.json({ error: "Connexion requise" }, { status: 401 });
    if (!(await getEntitlements(ctx.org.id)).canExcelImport) return NextResponse.json({ error: "Formule Volume requise" }, { status: 403 });
    const lots = await (await getDb()).query<ExportLot>(
      "select reference, material, form, grade, condition, estimated_weight_kg, price_per_t_cents, packaging, description, external_ref, legal_qualification, specs from lots where seller_org_id = $1 and status <> 'brouillon' order by created_at desc limit 500",
      [ctx.org.id],
    );
    return new NextResponse(new Uint8Array(exportLotsWorkbook(lots, await loadSpecRefs())), {
      headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": 'attachment; filename="mes-lots-precedents.xlsx"', "Cache-Control": "private, no-store" },
    });
  }
  const fam = req.nextUrl.searchParams.get("famille");
  const family = fam && MATERIALS.some((m) => m.code === fam) ? fam : undefined;
  const buf = templateWorkbook(family, family ? await loadSpecRefs() : undefined);
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="modele-import-la-bonne-chute${family ? `-${family}` : ""}.xlsx"`,
    },
  });
}
