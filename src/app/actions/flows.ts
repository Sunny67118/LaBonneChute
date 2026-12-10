"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/server/db";
import { requireAdmin, requireOrg } from "@/server/auth";
import { runAction, str, withOk } from "@/server/action-utils";
import { audit } from "@/server/notify";
import { rateLimit } from "@/server/rate-limit";
import { DeclareSchema, setFollow, setLotFlow, updateFlow } from "@/server/flows";
import { NeedSchema, deleteNeed, linkFlow, saveNeed } from "@/server/supply";
import { activateModel, deactivateModels, runFlowJobs } from "@/server/flow-jobs";
import { UserError } from "@/lib/errors";
import { isDemoMode } from "@/lib/demo";
import { APPRO_VIEW_COOKIE } from "@/lib/appro-view";

const ALERT_KEYS = ["missing", "regularity", "new_source", "coverage", "dominant"] as const;

// ---------------------------------------------------------------------------------------------
// Acheteur : besoins, sources
// ---------------------------------------------------------------------------------------------

export async function saveNeedAction(fd: FormData) {
  const ctx = await requireOrg();
  const id = str(fd, "id") || undefined;
  await runAction(id ? `/app/acheter/approvisionnement/${id}?modifier=1` : "/app/acheter/approvisionnement", async () => {
    const share = str(fd, "capturable_share");
    const input = NeedSchema.parse({
      name: str(fd, "name"),
      material: str(fd, "material"),
      requirement_id: str(fd, "requirement_id") || null,
      qty_kg_per_period: str(fd, "qty_kg_per_period"),
      period_weeks: str(fd, "period_weeks"),
      reaction_days: str(fd, "reaction_days"),
      tolerance_pct: str(fd, "tolerance_pct"),
      radius_km: str(fd, "radius_km"),
      capturable_share: share ? Number(share) / 100 : null,
      alerts: Object.fromEntries(ALERT_KEYS.map((k) => [k, fd.get(`alert_${k}`) === "on"])),
    });
    const needId = await saveNeed(ctx.org.id, input, id, ctx.user.id);
    revalidatePath("/app/acheter/approvisionnement");
    return withOk(`/app/acheter/approvisionnement/${needId}`, id ? "Besoin mis à jour." : "Besoin créé : rattachez maintenant des sources.");
  });
}

export async function needOpAction(fd: FormData) {
  const ctx = await requireOrg();
  const id = str(fd, "id");
  const op = str(fd, "op");
  await runAction(`/app/acheter/approvisionnement/${id}`, async () => {
    const db = await getDb();
    if (op === "delete") {
      await deleteNeed(ctx.org.id, id);
      return withOk("/app/acheter/approvisionnement", "Besoin supprimé.");
    }
    if (op === "toggle") {
      const r = await db.one("update supply_needs set active = not active, updated_at = now() where id = $1 and organization_id = $2 returning id", [id, ctx.org.id]);
      if (!r) throw new UserError("Besoin introuvable.");
      return withOk(`/app/acheter/approvisionnement/${id}`, "Statut du besoin modifié.");
    }
    if (op === "recompute") {
      // Recalcul à la demande, limité (simulation de quelques milliers de trajectoires).
      if (!(await rateLimit(`coverage:${ctx.org.id}`, 20, 3600))) throw new UserError("Trop de recalculs : réessayez dans une heure.");
      await db.query("delete from need_coverage_runs where need_id = $1 and scenario is null and need_id in (select id from supply_needs where organization_id = $2)", [id, ctx.org.id]);
      return withOk(`/app/acheter/approvisionnement/${id}`, "Couverture recalculée.");
    }
  });
}

export async function linkFlowAction(fd: FormData) {
  const ctx = await requireOrg();
  const needId = str(fd, "need_id");
  const back = str(fd, "back") || `/app/acheter/approvisionnement/${needId}`;
  await runAction(back, async () => {
    await linkFlow(ctx.org.id, needId, str(fd, "flow_id"), str(fd, "on") === "1");
    const db = await getDb();
    await db.query("delete from need_coverage_runs where need_id = $1 and scenario is null", [needId]);
    const on = str(fd, "on") === "1";
    // Retour immédiat + « Annuler » (N3) : le jeton décrit l'état à rétablir, revérifié côté serveur.
    const undo = `link|${needId}|${str(fd, "flow_id")}|${on ? "0" : "1"}`;
    return `${withOk(`/app/acheter/approvisionnement/${needId}`, on ? "Source ajoutée à votre besoin." : "Source retirée de votre besoin.")}&annuler=${encodeURIComponent(undo)}`;
  });
}

export async function followFlowAction(fd: FormData) {
  const ctx = await requireOrg();
  const id = str(fd, "flow_id");
  await runAction(`/app/acheter/sources/${id}`, async () => {
    await setFollow(ctx.org.id, id, str(fd, "on") === "1");
    return withOk(`/app/acheter/sources/${id}`, str(fd, "on") === "1" ? "Vous suivez cette source." : "Vous ne suivez plus cette source.");
  });
}

// ---------------------------------------------------------------------------------------------
// Vendeur : flux
// ---------------------------------------------------------------------------------------------

export async function updateFlowAction(fd: FormData) {
  const ctx = await requireOrg();
  const id = str(fd, "id");
  await runAction(`/app/vendre/flux/${id}`, async () => {
    const freq = str(fd, "frequency");
    const vol = str(fd, "volume_kg");
    const declared = str(fd, "declare") === "1"
      ? DeclareSchema.parse({ frequency: freq || null, volume_kg: vol ? vol.replace(",", ".") : null, weekdays: fd.getAll("weekdays").map(String) })
      : undefined;
    const visibility = z.enum(["standard", "minimal", "masque"]).optional().parse(str(fd, "visibility") || undefined);
    const status = z.enum(["actif", "pause", "archive"]).optional().parse(str(fd, "status") || undefined);
    await updateFlow(ctx.org.id, id, { declared, visibility, status, label: str(fd, "label") || undefined }, ctx.user.id);
    revalidatePath("/app/vendre/flux");
    return withOk(status === "archive" ? "/app/vendre/flux" : `/app/vendre/flux/${id}`, "Flux mis à jour.");
  });
}

export async function setLotFlowAction(fd: FormData) {
  const ctx = await requireOrg();
  const lotId = str(fd, "lot_id");
  await runAction(`/app/vendre/lots/${lotId}`, async () => {
    const target = str(fd, "flow");
    if (target !== "new" && !z.uuid().safeParse(target).success) throw new UserError("Choisissez un flux.");
    await setLotFlow(ctx.org.id, lotId, target, ctx.user.id);
    return withOk(`/app/vendre/lots/${lotId}`, "Flux du lot confirmé.");
  });
}

// ---------------------------------------------------------------------------------------------
// Administration : radar
// ---------------------------------------------------------------------------------------------

export async function radarAdminAction(fd: FormData) {
  const ctx = await requireAdmin();
  const op = str(fd, "op");
  await runAction("/admin/radar", async () => {
    const db = await getDb();
    if (op === "run" || op === "train") {
      const r = await runFlowJobs({ train: op === "train" ? "force" : "never" });
      await audit(`radar.${op}`, { userId: ctx.user.id, details: { error: r.error ?? false } });
      return withOk("/admin/radar", r.error ? "Tâche terminée avec une erreur : voir le journal." : op === "train" ? "Entraînement et recalcul terminés." : "Recalcul terminé.");
    }
    if (op === "activate") {
      const v = str(fd, "version");
      await activateModel(v);
      await audit("radar.activate", { userId: ctx.user.id, details: { version: v } });
      return withOk("/admin/radar", `Version ${v} activée (les prévisions seront recalculées à la prochaine tâche).`);
    }
    if (op === "seed_large") {
      if (!isDemoMode()) throw new UserError("Jeu de démonstration réservé au mode démo.");
      const { seedDemoLarge } = await import("@/server/seed-demo-large");
      const r = await db.tx((q) => seedDemoLarge(q));
      await audit("radar.seed_large", { userId: ctx.user.id, details: r ? { flows: r.flows, ms: r.ms } : { skipped: true } });
      return withOk("/admin/radar", r ? `Jeu de démonstration étendu ajouté (${r.flows} flux, ${r.historicalLots} lots historiques, ${r.transactions} ventes, ${r.onlineLots} lots en ligne) en ${Math.round(r.ms / 1000)} s.` : "Jeu étendu déjà présent.");
    }
    if (op === "deactivate") {
      await deactivateModels();
      await audit("radar.deactivate", { userId: ctx.user.id });
      return withOk("/admin/radar", "Aucun modèle actif : statistiques seules.");
    }
    if (op === "flag") {
      const on = str(fd, "on") === "1";
      await db.query(
        "insert into settings(key, value, description) values ('feature_flow_ml', $1, 'Radar : prévision ML activée') on conflict (key) do update set value = excluded.value, updated_at = now()",
        [JSON.stringify(on)],
      );
      await audit("radar.flag", { userId: ctx.user.id, details: { on } });
      return withOk("/admin/radar", on ? "Prévision ML activée." : "Prévision ML coupée : statistiques seules.");
    }
  });
}

// ---------------------------------------------------------------------------------------------
// Simplification (N3) : vue Simple / Détaillée mémorisée, annulation de la dernière action
// ---------------------------------------------------------------------------------------------

export async function setApproViewAction(fd: FormData) {
  await requireOrg();
  const mode = z.enum(["simple", "detaille"]).parse(str(fd, "mode"));
  const { cookies } = await import("next/headers");
  (await cookies()).set(APPRO_VIEW_COOKIE, mode, { path: "/app", maxAge: 365 * 86400, sameSite: "lax", httpOnly: true });
  const back = str(fd, "back");
  const target = back.startsWith("/app/") ? back : "/app/acheter/approvisionnement";
  revalidatePath(target);
  const { redirect } = await import("next/navigation");
  redirect(target);
}

/** Jeton d'annulation porté par le toast (« Annuler ») : `link|<besoin>|<source>|<0|1>` = état à rétablir. */
const UndoSchema = z.tuple([z.literal("link"), z.uuid(), z.uuid(), z.enum(["0", "1"])]);

export async function undoAction(fd: FormData) {
  const ctx = await requireOrg();
  const parsed = UndoSchema.safeParse(str(fd, "token").split("|"));
  if (!parsed.success) throw new UserError("Annulation impossible.");
  const [, needId, flowId, on] = parsed.data;
  await runAction(`/app/acheter/approvisionnement/${needId}`, async () => {
    await linkFlow(ctx.org.id, needId, flowId, on === "1");
    const db = await getDb();
    await db.query("delete from need_coverage_runs where need_id = $1 and scenario is null", [needId]);
    return withOk(`/app/acheter/approvisionnement/${needId}`, "Action annulée.");
  });
}
