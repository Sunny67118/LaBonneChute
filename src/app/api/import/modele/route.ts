import { NextResponse, type NextRequest } from "next/server";
import { templateWorkbook } from "@/server/importer";
import { loadSpecRefs } from "@/server/specs";
import { MATERIALS } from "@/lib/format";

/** Modèle d'import : générique, ou par famille (`?famille=acier`) avec les colonnes de la fiche technique. */
export async function GET(req: NextRequest) {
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
