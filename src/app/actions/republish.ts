"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOrg } from "@/server/auth";
import { runAction, str, withOk } from "@/server/action-utils";
import { rateLimit } from "@/server/rate-limit";
import { confirmCheck, duplicateLot, duplicateMany, DUPLICATE_LIMITS, setReminder } from "@/server/republish";
import { BusinessError } from "@/server/transactions";
import { getDb } from "@/server/db";

async function limit(orgId: string, n = 1) {
  for (let i = 0; i < n; i++)
    if (!(await rateLimit(`dup:m:${orgId}`, DUPLICATE_LIMITS.perMinute, 60)) || !(await rateLimit(`dup:d:${orgId}`, DUPLICATE_LIMITS.perDay, 86400)))
      throw new BusinessError("Trop de remises en vente rapprochées : réessayez dans quelques minutes.");
}

const dateOrNull = (v: string) => {
  if (!v) return null;
  const d = new Date(`${v}T06:00:00`);
  if (Number.isNaN(d.getTime())) throw new BusinessError("Date de disponibilité invalide.");
  return d;
};

/** « Remettre en vente » / « Dupliquer » / « Programmer » : brouillon à confirmer, jamais publié automatiquement. */
export async function republishAction(fd: FormData) {
  const ctx = await requireOrg();
  const id = str(fd, "id");
  await runAction(`/app/vendre/lots/${id}/remettre`, async () => {
    await limit(ctx.org.id);
    const db = await getDb();
    const src = await db.one<{ status: string }>("select status from lots where id = $1 and seller_org_id = $2", [z.string().uuid().parse(id), ctx.org.id]);
    if (!src) throw new BusinessError("Lot introuvable.");
    // Pas de doublon involontaire : un lot encore en ligne ou réservé demande une confirmation explicite.
    if (["publie", "reserve"].includes(src.status) && str(fd, "confirm_extra") !== "1")
      throw new BusinessError("Ce lot est toujours disponible : cochez « Je mets en vente un lot supplémentaire » pour continuer.");
    const availableFrom = str(fd, "schedule") === "1" ? dateOrNull(str(fd, "available_from")) : null;
    if (str(fd, "schedule") === "1" && !availableFrom) throw new BusinessError("Choisissez la date de disponibilité.");
    const lot = await duplicateLot(ctx.org.id, id, { userId: ctx.user.id, availableFrom });
    const wd = str(fd, "reminder");
    if (wd !== "") await setReminder(ctx.org.id, id, Number(wd), ctx.user.id);
    revalidatePath("/app/vendre/lots");
    return withOk(`/app/vendre/lots/${lot.id}`, str(fd, "mode") === "duplicate" ? "Brouillon créé à partir du lot précédent." : "Lot prêt : confirmez les points ci-dessous puis publiez.");
  });
}

/** Sélection multiple dans « Mes lots » (Volume / Connecté). */
export async function republishManyAction(fd: FormData) {
  const ctx = await requireOrg();
  await runAction("/app/vendre/lots", async () => {
    const ids = fd.getAll("ids").map(String).filter((x) => z.string().uuid().safeParse(x).success);
    await limit(ctx.org.id, Math.max(1, ids.length));
    const lots = await duplicateMany(ctx.org.id, ids, { userId: ctx.user.id });
    revalidatePath("/app/vendre/lots");
    return withOk("/app/vendre/lots?filtre=a_confirmer", `${lots.length} brouillon(s) créé(s) : confirmez photo, quantité et prix de chacun avant de publier.`);
  });
}

export async function confirmCheckAction(fd: FormData) {
  const ctx = await requireOrg();
  const id = str(fd, "id");
  await runAction(`/app/vendre/lots/${id}`, async () => {
    await confirmCheck(ctx.org.id, id, Object.fromEntries([...fd.entries()].filter(([k, v]) => typeof v === "string" && k !== "id" && !k.startsWith("$"))), ctx.user.id);
    revalidatePath(`/app/vendre/lots/${id}`);
    return `/app/vendre/lots/${id}#a-confirmer`;
  });
}

export async function reminderAction(fd: FormData) {
  const ctx = await requireOrg();
  const id = str(fd, "id");
  await runAction(`/app/vendre/lots/${id}/remettre`, async () => {
    const wd = str(fd, "reminder");
    await setReminder(ctx.org.id, id, wd === "" ? null : Number(wd), ctx.user.id);
    return withOk(`/app/vendre/lots/${id}/remettre`, wd === "" ? "Rappel supprimé." : "Rappel enregistré : vous recevrez une notification, rien ne sera publié sans vous.");
  });
}
