"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/server/db";
import { requireOrg } from "@/server/auth";
import { runAction, str, toMessage, withOk } from "@/server/action-utils";
import { saveLotSpecs } from "@/server/specs";
import { addLotDocument, confirmLotDocument, deleteLotDocument, extractFromDocument, DOC_KINDS, type DocKind, type ExtractProposal } from "@/server/lot-documents";
import { findEligibleBuyers, type LotRow } from "@/server/lots";
import { saveTemplate } from "@/server/spec-templates";
import { RequirementSchema, saveRequirement } from "@/server/requirements";
import { audit, notify } from "@/server/notify";
import { rateLimit } from "@/server/rate-limit";
import { BusinessError } from "@/server/transactions";

function jsonObj(fd: FormData, k: string): Record<string, unknown> {
  try {
    const v = JSON.parse(str(fd, k) || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

async function ownLot(id: string, orgId: string) {
  const db = await getDb();
  const lot = await db.one<LotRow>("select * from lots where id = $1 and seller_org_id = $2", [id, orgId]);
  if (!lot) throw new BusinessError("Lot introuvable.");
  return lot;
}

/** Modification de la fiche : nouvelle version ; modification importante d'un lot en ligne → acheteurs intéressés prévenus. */
export async function updateLotSpecsAction(fd: FormData) {
  const ctx = await requireOrg();
  const id = str(fd, "id");
  await runAction(`/app/vendre/lots/${id}`, async () => {
    const lot = await ownLot(id, ctx.org.id);
    if (!["brouillon", "publie", "expire"].includes(lot.status)) throw new BusinessError("Fiche figée : une vente est en cours.");
    const db = await getDb();
    const res = await db.tx((q) =>
      saveLotSpecs(id, { specs: jsonObj(fd, "specs"), provenance: jsonObj(fd, "spec_provenance") }, { enforceRequired: lot.status === "publie", userId: ctx.user.id }, q),
    );
    if (res.important && lot.status === "publie") await notifyInterested(lot, res.changed);
    await audit("lot.specs_update", { userId: ctx.user.id, orgId: ctx.org.id, targetType: "lot", targetId: id, details: { version: res.version, changed: res.changed } });
    revalidatePath(`/app/vendre/lots/${id}`);
    return withOk(`/app/vendre/lots/${id}`, res.changed.length ? `Fiche enregistrée (version ${res.version}).` : "Aucune modification.");
  });
}

/** Acheteurs qui suivent le lot (favori) ou dont une alerte correspond. */
async function notifyInterested(lot: LotRow, keys: string[]) {
  const db = await getDb();
  const favs = await db.query<{ organization_id: string }>("select organization_id from favorites where lot_id = $1", [lot.id]);
  const alerts = await findEligibleBuyers(lot).catch(() => []);
  const orgs = new Set([...favs.map((f) => f.organization_id), ...alerts.map((a) => a.organization_id)]);
  for (const o of orgs)
    await notify(o, { kind: "lot.spec_changed", title: `Fiche modifiée : ${lot.title}`, body: `Le vendeur a modifié des informations importantes (${keys.slice(0, 4).join(", ")}). Vérifiez la fiche avant d'acheter.`, link: `/app/acheter/catalogue/${lot.id}` });
}

export async function addDocumentAction(fd: FormData) {
  const ctx = await requireOrg();
  const id = str(fd, "id");
  await runAction(`/app/vendre/lots/${id}`, async () => {
    if (!(await rateLimit(`doc-upload:${ctx.org.id}`, 30, 3600))) throw new BusinessError("Trop d'envois de documents : réessayez dans une heure.");
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) throw new BusinessError("Choisissez un fichier.");
    const kind = str(fd, "kind") as DocKind;
    if (!DOC_KINDS.some((d) => d.code === kind)) throw new BusinessError("Type de document inconnu.");
    const justifies = fd.getAll("justifies").filter((x): x is string => typeof x === "string" && /^[a-z0-9_]{1,40}$/.test(x));
    await addLotDocument(ctx.org.id, ctx.user.id, id, { buf: Buffer.from(await file.arrayBuffer()), filename: file.name }, { kind, justifies });
    revalidatePath(`/app/vendre/lots/${id}`);
    return withOk(`/app/vendre/lots/${id}`, "Document ajouté.");
  });
}

export async function documentAction(fd: FormData) {
  const ctx = await requireOrg();
  const id = str(fd, "id");
  const doc = str(fd, "doc");
  await runAction(`/app/vendre/lots/${id}`, async () => {
    if (str(fd, "op") === "confirm") await confirmLotDocument(ctx.org.id, ctx.user.id, doc);
    else await deleteLotDocument(ctx.org.id, ctx.user.id, doc);
    revalidatePath(`/app/vendre/lots/${id}`);
    return withOk(`/app/vendre/lots/${id}`, str(fd, "op") === "confirm" ? "Document confirmé pour ce lot." : "Document supprimé.");
  });
}

/** Lecture assistée (IA) : renvoie des propositions, jamais enregistrées automatiquement. */
export async function extractDocumentAction(docId: string): Promise<{ proposal: ExtractProposal | null; notice: string | null; error?: string }> {
  try {
    const ctx = await requireOrg();
    if (!(await rateLimit(`doc-extract:${ctx.org.id}`, 20, 3600))) return { proposal: null, notice: null, error: "Trop de lectures automatiques : réessayez plus tard." };
    return await extractFromDocument(ctx.org.id, ctx.user.id, z.string().uuid().parse(docId));
  } catch (e) {
    return { proposal: null, notice: null, error: toMessage(e) };
  }
}

/** Réponse du vendeur ajoutée à la fiche (questions structurées des acheteurs). */
export async function addSpecQaAction(fd: FormData) {
  const ctx = await requireOrg();
  const id = str(fd, "id");
  await runAction(`/app/vendre/lots/${id}`, async () => {
    const lot = await ownLot(id, ctx.org.id);
    const qa = z.object({ q: z.string().trim().min(3).max(200), a: z.string().trim().min(1).max(600) }).parse({ q: str(fd, "q"), a: str(fd, "a") });
    const cur = ((lot as unknown as { spec_qa: { q: string; a: string }[] }).spec_qa ?? []).slice(-19);
    const db = await getDb();
    await db.query("update lots set spec_qa = $2, updated_at = now() where id = $1", [id, JSON.stringify([...cur, { ...qa, at: new Date().toISOString() }])]);
    return withOk(`/app/vendre/lots/${id}`, "Réponse ajoutée à la fiche.");
  });
}

export async function saveTemplateFromLotAction(fd: FormData) {
  const ctx = await requireOrg();
  const id = str(fd, "id");
  await runAction(`/app/vendre/lots/${id}`, async () => {
    const lot = await ownLot(id, ctx.org.id);
    await saveTemplate(ctx.org.id, {
      name: str(fd, "name") || lot.title.slice(0, 80),
      material: lot.material,
      form: lot.form,
      grade: lot.grade,
      condition: lot.condition,
      packaging: lot.packaging,
      specs: lot.specs ?? {},
      spec_provenance: lot.spec_provenance ?? {},
    });
    return withOk(`/app/vendre/lots/${id}`, "Fiche modèle enregistrée dans « Mes matières habituelles ».");
  });
}

// ---------------------------------------------------------------------------------------------
// Cahiers des charges acheteur (K8.5)
// ---------------------------------------------------------------------------------------------
const numOrNull = (v: string) => (v === "" ? null : Number(v.replace(",", ".")));

export async function saveRequirementAction(fd: FormData) {
  const ctx = await requireOrg();
  await runAction("/app/acheter/besoins", async () => {
    if (!(await rateLimit(`req-save:${ctx.org.id}`, 60, 3600))) throw new BusinessError("Trop de modifications : réessayez plus tard.");
    const input = RequirementSchema.parse({
      name: str(fd, "name"),
      material: str(fd, "material"),
      criteria: jsonObj(fd, "criteria"),
      quantity_kg: numOrNull(str(fd, "quantity_kg")),
      frequency: str(fd, "frequency") || null,
    });
    const id = str(fd, "id") || undefined;
    const saved = await saveRequirement(ctx.org.id, input, id ? z.string().uuid().parse(id) : undefined);
    await audit(id ? "requirement.update" : "requirement.create", { userId: ctx.user.id, orgId: ctx.org.id, targetType: "buyer_requirement", targetId: saved });
    revalidatePath("/app/acheter/besoins");
    return withOk("/app/acheter/besoins", "Cahier des charges enregistré.");
  });
}

export async function requirementOpAction(fd: FormData) {
  const ctx = await requireOrg();
  await runAction("/app/acheter/besoins", async () => {
    const id = z.string().uuid().parse(str(fd, "id"));
    const db = await getDb();
    if (str(fd, "op") === "delete") await db.query("delete from buyer_requirements where id=$1 and organization_id=$2", [id, ctx.org.id]);
    else await db.query("update buyer_requirements set active = not active, updated_at=now() where id=$1 and organization_id=$2", [id, ctx.org.id]);
    revalidatePath("/app/acheter/besoins");
    return withOk("/app/acheter/besoins", str(fd, "op") === "delete" ? "Cahier des charges supprimé." : "Statut modifié.");
  });
}
