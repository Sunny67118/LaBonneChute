"use server";
import { headers } from "next/headers";
import { createHash } from "node:crypto";
import { requireAdmin } from "@/server/auth";
import { runAction, str, withOk } from "@/server/action-utils";
import { audit } from "@/server/notify";
import { rateLimit } from "@/server/rate-limit";
import { InterestSchema, StatusSchema, registerErpInterest, setErpStatus } from "@/server/erp-connectors";
import { UserError } from "@/lib/errors";

/** « Être prévenu » (public) : consentement obligatoire, débit limité par IP (empreinte, jamais l'IP en clair). */
export async function erpInterestAction(fd: FormData) {
  await runAction("/connecteur-erp#etre-prevenu", async () => {
    const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
    const key = createHash("sha256").update(ip).digest("hex").slice(0, 16);
    if (!(await rateLimit(`erp-interest:${key}`, 5, 3600))) throw new UserError("Trop de demandes : réessayez plus tard.");
    const parsed = InterestSchema.safeParse({ connector: str(fd, "connector"), email: str(fd, "email"), company: str(fd, "company"), consent: str(fd, "consent") });
    if (!parsed.success) throw new UserError(parsed.error.issues[0]?.message.includes("consentement") ? parsed.error.issues[0].message : "Vérifiez l'adresse e-mail et cochez la case de consentement.");
    await registerErpInterest(parsed.data);
    // Journal sans donnée personnelle : seulement le connecteur.
    await audit("erp.interest", { details: { connector: parsed.data.connector } });
    return withOk("/connecteur-erp", "C'est noté : nous vous écrirons quand ce connecteur avancera.") + "#etre-prevenu";
  });
}

export async function erpStatusAction(fd: FormData) {
  const ctx = await requireAdmin();
  await runAction("/admin/connecteurs", async () => {
    const input = StatusSchema.parse({ code: str(fd, "code"), status: str(fd, "status"), note: str(fd, "note") || undefined });
    await setErpStatus(input);
    await audit("erp.status", { userId: ctx.user.id, details: { code: input.code, status: input.status } });
    return withOk("/admin/connecteurs", "Statut mis à jour.");
  });
}
