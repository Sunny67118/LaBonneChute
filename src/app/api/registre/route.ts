import { NextResponse, type NextRequest } from "next/server";
import { getCtx } from "@/server/auth";
import { loadRegistry, registryCsv, registryPdf } from "@/server/documents";
import { audit } from "@/server/notify";

/** Export du registre chronologique (CSV ou PDF) sur une période. Admin : ?org=<id>. */
export async function GET(req: NextRequest) {
  const ctx = await getCtx();
  if (!ctx) return NextResponse.redirect(new URL("/connexion", req.url));
  const sp = req.nextUrl.searchParams;
  const orgId = ctx.user.is_admin && sp.get("org") ? sp.get("org")! : ctx.org?.id;
  if (!orgId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });
  const from = sp.get("from") ?? `${new Date().getFullYear()}-01-01`;
  const to = sp.get("to") ?? `${new Date().getFullYear()}-12-31`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return NextResponse.json({ error: "Dates invalides" }, { status: 400 });
  const rows = await loadRegistry(orgId, from, to);
  await audit("registry.export", { userId: ctx.user.id, orgId, details: { from, to, format: sp.get("format") } });
  if (sp.get("format") === "csv")
    return new NextResponse(registryCsv(rows), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="registre-${from}-${to}.csv"` } });
  const { getDb } = await import("@/server/db");
  const org = await (await getDb()).one<{ name: string; siret: string | null }>("select name, siret from organizations where id = $1", [orgId]);
  const pdf = await registryPdf(org?.name ?? "", org?.siret ?? null, from, to, rows);
  return new NextResponse(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="registre-${from}-${to}.pdf"` } });
}
