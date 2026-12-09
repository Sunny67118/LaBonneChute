import { NextResponse, type NextRequest } from "next/server";
import { requireApiOrg } from "@/server/api-auth";
import { parseSpreadsheet, suggestMapping } from "@/server/importer";
import { getEntitlements } from "@/server/entitlements";

export async function POST(req: NextRequest) {
  const ctx = await requireApiOrg({ sell: true });
  if (ctx instanceof NextResponse) return ctx;
  if (!(await getEntitlements(ctx.org)).canExcelImport) return NextResponse.json({ error: "L'import Excel est inclus dans les formules Volume et Connecté." }, { status: 403 });
  const fd = await req.formData();
  const file = fd.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Fichier manquant" }, { status: 400 });
  if (file.size > 5 * 1024 * 1024) return NextResponse.json({ error: "Fichier trop lourd (5 Mo max)" }, { status: 400 });
  if (!/\.(xlsx|xls|csv)$/i.test(file.name)) return NextResponse.json({ error: "Formats acceptés : .xlsx, .xls, .csv" }, { status: 400 });
  try {
    const { headers, rows } = parseSpreadsheet(Buffer.from(await file.arrayBuffer()), file.name);
    if (rows.length === 0) return NextResponse.json({ error: "Fichier vide" }, { status: 400 });
    return NextResponse.json({ filename: file.name, headers, rows, mapping: suggestMapping(headers) });
  } catch {
    return NextResponse.json({ error: "Fichier illisible" }, { status: 400 });
  }
}
