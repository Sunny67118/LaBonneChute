import { NextResponse, type NextRequest } from "next/server";
import { requireApiOrg } from "@/server/api-auth";
import { commitImport, type Mapping } from "@/server/importer";
import { getEntitlements } from "@/server/entitlements";
import { audit } from "@/server/notify";
import { toMessage } from "@/server/action-utils";

export async function POST(req: NextRequest) {
  const ctx = await requireApiOrg({ sell: true });
  if (ctx instanceof NextResponse) return ctx;
  if (!(await getEntitlements(ctx.org)).canExcelImport) return NextResponse.json({ error: "Formule Volume requise" }, { status: 403 });
  const b = (await req.json()) as { filename: string; rows: Record<string, string>[]; mapping: Mapping; mode: "all_or_nothing" | "valid_only" };
  try {
    const r = await commitImport(ctx.org.id, String(b.filename).slice(0, 200), b.rows.slice(0, 2000), b.mapping, b.mode === "valid_only" ? "valid_only" : "all_or_nothing");
    await audit("import.commit", { userId: ctx.user.id, orgId: ctx.org.id, details: { imported: r.imported, errors: r.errors.length } });
    return NextResponse.json({ imported: r.imported, errors: r.errors.map(({ line, errors }) => ({ line, errors })) });
  } catch (e) {
    return NextResponse.json({ error: toMessage(e) }, { status: 400 });
  }
}
