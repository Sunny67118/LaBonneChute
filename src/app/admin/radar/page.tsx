import { requireAdmin } from "@/server/auth";
import { getDb } from "@/server/db";
import { mlEnabled } from "@/server/flows";
import { Badge, Button, Card, Flash, PageHeader, Table } from "@/components/ui";
import { METHOD_LABELS, type Method, type Metrics } from "@/lib/forecast/backtest";
import { radarAdminAction } from "@/app/actions/flows";

export const metadata = { title: "Radar d'approvisionnement" };
// Jeu de démonstration étendu (≈ 20 à 40 s) : durée maximale de la fonction relevée.
export const maxDuration = 300;

const f3 = (x: number | null | undefined) => (x == null || !Number.isFinite(x) ? "—" : x.toLocaleString("fr-FR", { maximumFractionDigits: 3 }));
const p = (x: number | null | undefined) => (x == null ? "—" : `${Math.round(x * 100)} %`);

/** Administration du radar (L4) : métriques de validation, versions du modèle, journal des tâches, flux sous-performants. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  await requireAdmin();
  const db = await getDb();
  const largeDone = !!(await db.one("select 1 from settings where key = 'demo_large_version'"));
  const [enabled, models, jobs, counts, under] = await Promise.all([
    mlEnabled(db),
    db.query<{ version: string; status: string; trained_at: string; demo: boolean; dataset: Record<string, number>; metrics: { table?: Partial<Record<Method, Record<string, Metrics | null>>>; reason?: string; perFlow?: Record<string, { use: string }> } }>(
      "select version, status, trained_at, demo, dataset, metrics from model_registry order by trained_at desc limit 12",
    ),
    db.query<{ job: string; started_at: string; finished_at: string | null; status: string; details: Record<string, unknown> | null }>("select job, started_at, finished_at, status, details from ml_job_runs order by started_at desc limit 15"),
    db.one<{ flows: number; demo: number; needs: number; ml: number; insuff: number }>(
      `select (select count(*)::int from supply_flows where status <> 'archive') flows, (select count(*)::int from supply_flows where demo) demo,
              (select count(*)::int from supply_needs where active) needs,
              (select count(*)::int from (select distinct on (flow_id) level from flow_forecasts order by flow_id, computed_at desc) x where level = 'ml') ml,
              (select count(*)::int from (select distinct on (flow_id) level from flow_forecasts order by flow_id, computed_at desc) x where level = 'insuffisant') insuff`,
    ),
    // Flux dont le ML a perdu face au niveau 0, ou avec anomalies (dérive).
    db.query<{ label: string; level: string; anomalies: { kind: string }[]; validation: { stats: number; ml: number | null } | null }>(
      `select f.label, x.level, x.anomalies, x.reliability->'validation' validation from supply_flows f
       join lateral (select level, anomalies, reliability from flow_forecasts where flow_id = f.id order by computed_at desc limit 1) x on true
       where jsonb_array_length(x.anomalies) > 0 or (x.reliability->'validation'->>'use') = 'stats' order by f.label limit 30`,
    ),
  ]);
  const active = models.find((m) => m.status === "actif");
  const latest = active ?? models[0];
  const table = latest?.metrics.table;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Radar d'approvisionnement" subtitle="Prévisions des flux récurrents : modèle ML, validation, tâches planifiées." />
      <Flash sp={sp} />
      {latest?.demo && <p className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-2 text-sm"><strong>Données de démonstration</strong> : les métriques ci-dessous portent sur des séries synthétiques. Elles valident la chaîne de calcul, pas une performance réelle.</p>}
      <div className="grid gap-3 sm:grid-cols-5">
        {[["Flux suivis", counts?.flows], ["dont démo", counts?.demo], ["Besoins actifs", counts?.needs], ["Prévisions ML", counts?.ml], ["Données insuffisantes", counts?.insuff]].map(([k, v]) => (
          <Card key={String(k)} className="p-4"><p className="text-xs text-text-2">{k}</p><p className="font-display text-2xl font-semibold">{v ?? 0}</p></Card>
        ))}
      </div>
      <Card className="flex flex-wrap items-center gap-3">
        <span>Prévision ML : {enabled ? <Badge tone="green">activée</Badge> : <Badge tone="red">coupée</Badge>} {process.env.FEATURE_FLOW_ML === "off" && <Badge tone="warning">FEATURE_FLOW_ML=off</Badge>}</span>
        <form action={radarAdminAction}><input type="hidden" name="op" value="flag" /><input type="hidden" name="on" value={enabled ? "0" : "1"} /><Button variant="secondary">{enabled ? "Couper le ML" : "Activer le ML"}</Button></form>
        <form action={radarAdminAction}><input type="hidden" name="op" value="run" /><Button variant="secondary">Recalculer maintenant</Button></form>
        <form action={radarAdminAction}><input type="hidden" name="op" value="train" /><Button>Réentraîner et recalculer</Button></form>
        {!largeDone && <form action={radarAdminAction}><input type="hidden" name="op" value="seed_large" /><Button variant="secondary">Ajouter le jeu de démo étendu</Button></form>}
        {active && <form action={radarAdminAction}><input type="hidden" name="op" value="deactivate" /><Button variant="ghost">Statistiques seules</Button></form>}
      </Card>

      <Card>
        <h2 className="mb-2 font-display text-lg font-semibold">Validation {latest ? `— ${latest.version}` : ""}</h2>
        {latest?.metrics.reason && <p className="mb-2 text-sm">{latest.metrics.reason}</p>}
        {table ? (
          <Table
            head={["Méthode", "Horizon", "MAE relative", "Pinball", "Couverture P10–P90 (cible 70–90 %)", "Biais"]}
            rows={(Object.keys(METHOD_LABELS) as Method[]).flatMap((m) =>
              ["h1", "h4", "h12", "all"].map((h) => {
                const r = table[m]?.[h];
                return [h === "h1" ? METHOD_LABELS[m] : "", h === "all" ? "tous" : `${h.slice(1)} sem.`, p(r?.relMae), f3(r?.pinball), r?.coverage80 == null ? "—" : p(r.coverage80), r ? `${r.bias > 0 ? "+" : ""}${Math.round(r.bias * 100)} %` : "—"];
              }),
            )}
          />
        ) : <p className="text-sm text-text-2">Aucun entraînement encore.</p>}
        <p className="mt-2 text-xs text-text-3">Origines glissantes sur les 8 dernières semaines ; le modèle de validation ne voit que les semaines antérieures. Détail : docs/ML-EVAL.md.</p>
      </Card>

      <Card>
        <h2 className="mb-2 font-display text-lg font-semibold">Versions du modèle</h2>
        <Table
          head={["Version", "Statut", "Entraîné le", "Flux / lignes", "Flux en ML", ""]}
          rows={models.map((m) => [
            m.version,
            <Badge key="s" tone={m.status === "actif" ? "green" : m.status === "candidat" ? "info" : "neutral"}>{m.status}{m.demo ? " · démo" : ""}</Badge>,
            new Date(m.trained_at).toLocaleString("fr-FR"),
            `${m.dataset.flows ?? "?"} / ${m.dataset.rows ?? "?"}`,
            String(Object.values(m.metrics.perFlow ?? {}).filter((x) => x.use === "ml").length),
            m.status !== "actif" ? <form key="a" action={radarAdminAction}><input type="hidden" name="op" value="activate" /><input type="hidden" name="version" value={m.version} /><Button variant="secondary">Activer</Button></form> : "",
          ])}
          empty="Aucune version."
        />
      </Card>

      <Card>
        <h2 className="mb-2 font-display text-lg font-semibold">Flux à surveiller (dérive, ML battu)</h2>
        <Table
          head={["Flux", "Méthode", "Anomalies", "Pinball niveau 0 / ML"]}
          rows={under.map((u) => [u.label, u.level, u.anomalies.map((a) => a.kind).join(", ") || "—", u.validation ? `${f3(u.validation.stats)} / ${f3(u.validation.ml)}` : "—"])}
          empty="Rien à signaler."
        />
      </Card>

      <Card>
        <h2 className="mb-2 font-display text-lg font-semibold">Journal des tâches</h2>
        <Table
          head={["Tâche", "Début", "Durée", "Statut", "Détails"]}
          rows={jobs.map((j) => [
            j.job,
            new Date(j.started_at).toLocaleString("fr-FR"),
            j.finished_at ? `${((new Date(j.finished_at).getTime() - new Date(j.started_at).getTime()) / 1000).toFixed(1)} s` : "en cours",
            <Badge key="s" tone={j.status === "ok" ? "green" : j.status === "erreur" ? "red" : "info"}>{j.status}</Badge>,
            <code key="d" className="text-xs">{JSON.stringify(j.details ?? {}).slice(0, 160)}</code>,
          ])}
          empty="Aucune exécution."
        />
      </Card>
    </div>
  );
}
