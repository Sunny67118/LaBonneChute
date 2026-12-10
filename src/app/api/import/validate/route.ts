import { NextResponse, type NextRequest } from "next/server";
import { requireApiOrg } from "@/server/api-auth";
import { previewRows, type Mapping } from "@/server/importer";
import { loadSpecRefs } from "@/server/specs";

export async function POST(req: NextRequest) {
  const ctx = await requireApiOrg({ sell: true });
  if (ctx instanceof NextResponse) return ctx;
  const b = (await req.json()) as { rows: Record<string, string>[]; mapping: Mapping };
  const refs = await loadSpecRefs();
  return NextResponse.json({ results: previewRows(b.rows.slice(0, 2000), b.mapping, refs).map(({ line, ok, errors, warnings }) => ({ line, ok, errors, warnings })) });
}
