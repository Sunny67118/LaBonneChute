import "server-only";
import { sendDueReminders } from "./republish";
import { runFlowJobs } from "./flow-jobs";
import { getEmbedder, semanticSearchEnabled } from "./search/embedder";
import { indexPublishedLots } from "./search/semantic";
import { getDb } from "./db";
import { notify } from "./notify";
import { releasePayment, cancelPendingTransaction } from "./transactions";
import { findEligibleBuyers, type LotRow } from "./lots";
import { log } from "./log";
import { applyDueSubscriptionChanges } from "./billing";
import { purgeOrphanPhotos } from "./photos";
import { materialLabel, weight } from "@/lib/format";

/** Tâches planifiées (Vercel Cron → /api/cron, ou `npm run cron`). Idempotentes. */
export async function runCron() {
  const db = await getDb();
  const report = { flows: {} as Record<string, unknown>, republishReminders: 0, autoReleased: 0, expired: 0, reminders: 0, digests: 0, cancelledPending: 0, orphanPhotos: 0, searchIndexed: 0, agent: {} as Record<string, unknown>, subscriptions: { downgrades: 0, trials: 0, graces: 0 } };

  // 0. Abonnements : descentes arrivées à échéance, essais non convertis, impayés après la période de grâce
  report.subscriptions = await applyDueSubscriptionChanges();
  report.orphanPhotos = await purgeOrphanPhotos();
  // Remise en vente : rappels hebdomadaires (notification + lien direct, jamais de publication automatique).
  report.republishReminders = await sendDueReminders().catch(() => -1);
  // Radar d'approvisionnement : séries, prévisions, couverture, alertes ; réentraînement ML tous les 28 jours.
  report.flows = await runFlowJobs().catch(() => ({ error: true }));
  // Recherche intelligente : vecteurs des lots publiés manquants ou périmés.
  if (semanticSearchEnabled()) {
    try {
      const emb = await getEmbedder();
      report.searchIndexed = await indexPublishedLots(emb, await getDb());
    } catch {
      report.searchIndexed = -1;
    }
  }

  // 1. Libération automatique des fonds après N jours ouvrés sans litige
  const due = await db.query<{ id: string }>(
    `select id from transactions where status in ('paye','a_retirer','livre') and auto_release_at <= now()
     and not exists (select 1 from disputes d where d.transaction_id = transactions.id and d.status in ('ouvert','en_arbitrage'))`,
  );
  for (const t of due) {
    const r = await releasePayment(t.id).catch((e) => ({ released: false, reason: String(e) }));
    if (r.released) report.autoReleased++;
  }

  // 2. Paiements jamais finalisés (> 2 h) : on remet le lot en ligne
  const stale = await db.query<{ id: string }>("select id from transactions where status = 'en_attente_paiement' and created_at < now() - interval '2 hours'");
  for (const t of stale) {
    await cancelPendingTransaction(t.id);
    report.cancelledPending++;
  }

  // 3. Relance 5 jours avant expiration
  const soon = await db.query<{ id: string; seller_org_id: string; title: string }>(
    `update lots set reminder_sent_at = now() where status = 'publie' and reminder_sent_at is null
     and expires_at <= now() + interval '5 days' and expires_at > now() returning id, seller_org_id, title`,
  );
  for (const l of soon) {
    await notify(l.seller_org_id, {
      kind: "lot.expiring",
      title: `Votre annonce expire bientôt : ${l.title}`,
      body: "Pas encore d'acheteur. Astuces : baissez un peu le prix (restez entre 40 et 60 % du neuf), ajoutez des photos nettes, précisez les dimensions.",
      link: `/app/vendre/lots/${l.id}`,
      email: true,
    });
    report.reminders++;
  }

  // 4. Expiration des annonces sans acheteur
  const expired = await db.query<{ id: string; seller_org_id: string; title: string }>(
    "update lots set status = 'expire', updated_at = now() where status = 'publie' and expires_at <= now() returning id, seller_org_id, title",
  );
  for (const l of expired) {
    await notify(l.seller_org_id, { kind: "lot.expired", title: `Annonce expirée : ${l.title}`, body: "Vous pouvez la republier en un clic, éventuellement avec un prix ajusté.", link: `/app/vendre/lots/${l.id}` });
    report.expired++;
  }

  // 5. Résumé quotidien des alertes acheteurs (fréquence « quotidienne »)
  const alerts = await db.query<{ id: string; organization_id: string }>(
    "select id, organization_id from buyer_alerts where active and frequency = 'daily' and (last_digest_at is null or last_digest_at < now() - interval '20 hours')",
  );
  if (alerts.length) {
    const recent = await db.query<LotRow>("select * from lots where status = 'publie' and published_at > now() - interval '1 day'");
    const perOrg = new Map<string, LotRow[]>();
    for (const lot of recent) {
      for (const b of await findEligibleBuyers(lot)) {
        if (b.frequency !== "daily") continue;
        perOrg.set(b.organization_id, [...(perOrg.get(b.organization_id) ?? []), lot]);
      }
    }
    for (const [orgId, lots] of perOrg) {
      await notify(orgId, {
        kind: "alert.digest",
        title: `${lots.length} nouveau(x) lot(s) près de chez vous`,
        body: lots.slice(0, 10).map((l) => `• ${materialLabel(l.material)} — ${weight(l.estimated_weight_kg)} — ${l.title}`).join("\n"),
        link: "/catalogue",
        email: true,
      });
      report.digests++;
    }
    await db.query("update buyer_alerts set last_digest_at = now() where id = any($1::uuid[])", [alerts.map((a) => a.id)]);
  }

  // Assistant Chuti : purge selon la durée de rétention, index de la base de connaissances à jour.
  try {
    const { getAgentSettings } = await import("./agent/config");
    const { purgeAgentData } = await import("./agent/store");
    const { syncKbIndex } = await import("./agent/retrieval");
    report.agent = { purged: (await purgeAgentData((await getAgentSettings()).retention_days)).conversations, kb: await syncKbIndex({ waitMs: 20_000 }) };
  } catch {
    report.agent = { error: true };
  }

  log.info("cron.done", report);
  return report;
}
