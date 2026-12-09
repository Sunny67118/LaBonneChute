import { NextResponse } from "next/server";
import { templateWorkbook } from "@/server/importer";

export async function GET() {
  return new NextResponse(new Uint8Array(templateWorkbook()), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": 'attachment; filename="modele-import-la-bonne-chute.xlsx"' },
  });
}
