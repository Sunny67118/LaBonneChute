import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiOrg } from "@/server/api-auth";
import { suggestPrice } from "@/server/pricing-service";

const Body = z.object({
  material: z.string(),
  form: z.string().nullish(),
  weightKg: z.coerce.number().positive(),
  pricePerTonneEur: z.coerce.number().nonnegative().nullish(),
});

export async function POST(req: NextRequest) {
  const ctx = await requireApiOrg({ sell: true });
  if (ctx instanceof NextResponse) return ctx;
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Paramètres invalides" }, { status: 400 });
  const b = parsed.data;
  const s = await suggestPrice({
    material: b.material,
    form: b.form,
    weightKg: b.weightKg,
    pricePerTonneCents: b.pricePerTonneEur != null ? Math.round(b.pricePerTonneEur * 100) : null,
    sellerPlan: ctx.org.plan,
    subscriptionStatus: ctx.org.subscription_status,
  });
  return NextResponse.json(s);
}
