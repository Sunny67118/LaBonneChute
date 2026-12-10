"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/server/auth";
import { runAction, str, withOk } from "@/server/action-utils";
import { SPEC_REF_TABLES, deleteRef, importRefCsv, upsertRef, type SpecRefTable } from "@/server/spec-admin";
import { BusinessError } from "@/server/transactions";

const PATH = "/admin/matieres";
const tableOf = (fd: FormData): SpecRefTable => {
  const t = str(fd, "table");
  if (!(SPEC_REF_TABLES as readonly string[]).includes(t)) throw new BusinessError("Référentiel inconnu.");
  return t as SpecRefTable;
};
const back = (fd: FormData) => `${PATH}?onglet=${encodeURIComponent(str(fd, "table"))}${str(fd, "famille") ? `&famille=${encodeURIComponent(str(fd, "famille"))}` : ""}`;

/** Création / modification d'une ligne de référentiel (formulaire : un champ par colonne). */
export async function specRefSaveAction(fd: FormData) {
  const ctx = await requireAdmin();
  await runAction(back(fd), async () => {
    const table = tableOf(fd);
    const raw: Record<string, unknown> = {};
    for (const [k, v] of fd.entries()) if (typeof v === "string" && !["table", "famille", "id"].includes(k) && !k.startsWith("$")) raw[k] = v;
    // Cases à cocher non cochées : absentes du formulaire.
    for (const b of ["show_in_card", "filterable", "sensitive", "active"]) if (fd.has(`has_${b}`)) raw[b] = fd.has(b) ? "true" : "false";
    for (const k of Object.keys(raw)) if (k.startsWith("has_")) delete raw[k];
    await upsertRef(table, raw, ctx.user.id);
    revalidatePath(PATH);
    return withOk(back(fd), "Référentiel enregistré (journalisé).");
  });
}

export async function specRefDeleteAction(fd: FormData) {
  const ctx = await requireAdmin();
  await runAction(back(fd), async () => {
    await deleteRef(tableOf(fd), str(fd, "id"), ctx.user.id);
    revalidatePath(PATH);
    return withOk(back(fd), "Ligne retirée (journalisé).");
  });
}

export async function specRefImportAction(fd: FormData) {
  const ctx = await requireAdmin();
  await runAction(back(fd), async () => {
    const table = tableOf(fd);
    const f = fd.get("file");
    if (!(f instanceof File) || f.size === 0) throw new BusinessError("Choisissez un fichier CSV.");
    if (f.size > 2 * 1024 * 1024) throw new BusinessError("Fichier trop volumineux (2 Mo maximum).");
    const r = await importRefCsv(table, Buffer.from(await f.arrayBuffer()), ctx.user.id);
    if (r.errors.length) throw new BusinessError(`Import annulé : ${r.errors.slice(0, 5).join(" | ")}${r.errors.length > 5 ? ` (+${r.errors.length - 5})` : ""}`);
    revalidatePath(PATH);
    return withOk(back(fd), `${r.count} ligne(s) importée(s) (journalisées).`);
  });
}
