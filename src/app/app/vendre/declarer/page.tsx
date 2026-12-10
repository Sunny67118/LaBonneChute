import Link from "next/link";
import clsx from "clsx";
import { Camera, FileSpreadsheet, Lock, PlugZap } from "lucide-react";
import { requireOrg } from "@/server/auth";
import { getDb } from "@/server/db";
import { getEntitlements } from "@/server/entitlements";
import { getPlans } from "@/server/settings";
import { Alert, ButtonLink, Card, Flash, PageHeader } from "@/components/ui";
import { DeclareFlow } from "@/components/declare-flow";
import { ExcelPanel } from "@/components/declare/excel-panel";
import { ApiPanel } from "@/components/declare/api-panel";
import { UpgradeDrawer } from "@/components/declare/upgrade-drawer";
import { declareLotAction } from "@/app/actions/lots";
import { loadSpecRefs } from "@/server/specs";
import { loadDeclareContext } from "@/server/spec-templates";
import { PLAN_FEATURE_LABELS, planFeatures } from "@/lib/entitlements";
import { eur } from "@/lib/format";

import { PillarPhoto } from "@/components/illustrations";
import { IllustratedTutorial } from "@/components/illustrations/tutorial";
import { TUTORIALS } from "@/components/illustrations/tutorials";

export const metadata = { title: "Déclarer des chutes" };

type Mode = "photo" | "excel" | "api";
const MODES: { key: Mode; label: string; icon: typeof Camera; plan: "essentiel" | "volume" | "connecte"; planLabel: string }[] = [
  { key: "photo", label: "Photo / QR", icon: Camera, plan: "essentiel", planLabel: "Essentiel" },
  { key: "excel", label: "Import Excel / CSV", icon: FileSpreadsheet, plan: "volume", planLabel: "Volume" },
  { key: "api", label: "API / Connecteur ERP", icon: PlugZap, plan: "connecte", planLabel: "Connecté" },
];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireOrg();
  if (!ctx.org.can_sell)
    return (
      <div className="max-w-xl">
        <PageHeader title="Déclarer des chutes" />
        <Alert>Votre organisation n&apos;a pas le profil vendeur. Activez-le dans les paramètres.</Alert>
        <ButtonLink href="/app/compte" className="mt-3">Paramètres</ButtonLink>
      </div>
    );
  const [ent, plans] = await Promise.all([getEntitlements(ctx.org), getPlans()]);
  const allowed: Record<Mode, boolean> = { photo: ent.canPhoto, excel: ent.canExcelImport, api: ent.canApiErp };
  const asked = (["photo", "excel", "api"] as const).find((m) => m === sp.mode);
  const mode: Mode = asked ?? ctx.user.last_entry_mode ?? "photo";
  // Le dernier mode choisi est mémorisé par utilisateur.
  if (asked && asked !== ctx.user.last_entry_mode) await (await getDb()).query("update users set last_entry_mode = $2 where id = $1", [ctx.user.id, asked]);
  const current = MODES.find((m) => m.key === mode)!;
  const firstTime = !(await (await getDb()).one("select 1 from lots where seller_org_id = $1 limit 1", [ctx.org.id]));
  const tuto = TUTORIALS[mode === "excel" ? "csv" : mode === "api" ? "erp" : "photo"];
  const target = plans.find((p) => p.code === current.plan);

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader eyebrow="Vendre" title="Déclarer des chutes" subtitle="Choisissez comment ajouter vos lots. Vous validez toujours ce qui est proposé." />
      <nav aria-label="Mode d'ajout" data-agent-anchor="declarer-modes" data-agent-step={`declarer-${mode}`} className="mb-5 grid grid-cols-3 gap-1 rounded-2xl border border-line bg-bg-1 p-1">
        {MODES.map((m) => {
          const Icon = m.icon;
          const locked = !allowed[m.key];
          return (
            <Link
              key={m.key}
              href={`/app/vendre/declarer?mode=${m.key}`}
              aria-current={m.key === mode ? "page" : undefined}
              title={locked ? `Inclus dans la formule ${m.planLabel}` : undefined}
              className={clsx(
                "flex min-h-12 items-center justify-center gap-2 rounded-xl px-2 text-center text-sm font-medium transition",
                m.key === mode ? "bg-bg-3 text-text-1 shadow-sm" : "text-text-2 hover:bg-bg-2 hover:text-text-1",
              )}
            >
              <Icon aria-hidden className="h-4 w-4 shrink-0" />
              <span>{m.label}</span>
              {locked && (
                <>
                  <Lock aria-hidden className="h-3.5 w-3.5 shrink-0 text-text-3" />
                  <span className="sr-only">(verrouillé : inclus dans la formule {m.planLabel})</span>
                </>
              )}
            </Link>
          );
        })}
      </nav>
      <Flash sp={sp} />
      {firstTime && (
        <div className="mb-5 flex items-center gap-4 rounded-2xl border border-accent/40 bg-accent/5 p-4" data-testid="premiere-fois">
          <PillarPhoto className="hidden h-auto w-32 shrink-0 sm:block" />
          <div className="text-sm">
            <p className="font-semibold">Première déclaration ? Trois étapes suffisent.</p>
            <p className="text-text-2">Photographiez, vérifiez la fiche proposée, publiez. <Link href={`/aide/tutoriels#${mode === "excel" ? "csv" : mode === "api" ? "erp" : "photo"}`} className="underline">Voir le tutoriel illustré</Link></p>
          </div>
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
      <div className="min-w-0">
      {!allowed[mode] ? (
        <Card className="flex flex-col items-start gap-4 p-8">
          <span className="grid h-12 w-12 place-items-center rounded-xl bg-bg-3"><Lock aria-hidden className="h-6 w-6 text-accent" /></span>
          <div>
            <h2 className="font-display text-xl font-bold">{current.label} : inclus dans la formule {current.planLabel}</h2>
            <p className="mt-1 max-w-xl text-sm text-text-2">
              {mode === "excel"
                ? "Publiez des dizaines de lots d'un coup depuis votre fichier de chutes : modèle fourni, colonnes reconnues, erreurs signalées ligne par ligne."
                : "Vos lots sont créés automatiquement depuis votre ERP / MES : clés API, webhooks signés, journal des appels."}{" "}
              Et 0 % de commission vendeur sur vos ventes.
            </p>
          </div>
          <UpgradeDrawer
            plan={current.plan as "volume" | "connecte"}
            planLabel={current.planLabel}
            priceLabel={`${eur(Number(target?.monthly_price_cents ?? 0), { decimals: false })} / mois${Number(target?.setup_fee_cents ?? 0) > 0 ? ` + ${eur(Number(target!.setup_fee_cents), { decimals: false })} d'installation, à l'activation du connecteur` : ""}`}
            features={planFeatures(current.plan).map((f) => PLAN_FEATURE_LABELS[f])}
            canChange={ctx.role === "owner"}
          />
        </Card>
      ) : mode === "excel" ? (
        <ExcelPanel orgId={ctx.org.id} />
      ) : mode === "api" ? (
        <ApiPanel orgId={ctx.org.id} allowed back="/app/vendre/declarer?mode=api" />
      ) : (
        <>
          {ctx.org.lat == null && <div className="mb-4"><Alert>Adresse non géolocalisée : complétez-la dans les paramètres pour pouvoir publier.</Alert></div>}
          <div data-agent-anchor="declarer-photo"><DeclareFlow action={declareLotAction} defaultAddress={ctx.org.address ?? ""} refs={await loadSpecRefs()} {...await loadDeclareContext(ctx.org.id)} /></div>
        </>
      )}
      </div>
      <aside aria-label="Comment faire ?" className="lg:sticky lg:top-24 lg:self-start">
        <details open className="rounded-2xl border border-line bg-bg-1 p-4">
          <summary className="cursor-pointer text-sm font-semibold">Comment faire ? — {tuto.title.slice(3)}</summary>
          <div className="mt-3"><IllustratedTutorial steps={tuto.steps} compact headingLevel={4} /></div>
        </details>
      </aside>
      </div>
    </div>
  );
}
