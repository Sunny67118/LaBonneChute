import { nowMs } from "@/lib/time";
import clsx from "clsx";
import { Check, CreditCard, History, Minus, Sparkles } from "lucide-react";
import { requireOrg } from "@/server/auth";
import { getDb } from "@/server/db";
import { getPlans, getSettings } from "@/server/settings";
import { isStripeEnabled } from "@/server/stripe";
import { last12Months } from "@/server/dashboard";
import { Alert, Badge, Button, Card, Flash, PageHeader, Section } from "@/components/ui";
import { Bars } from "@/components/charts";
import { ThresholdSimulator } from "@/components/threshold-simulator";
import { dateFr, eur } from "@/lib/format";
import { PLAN_LABELS, PLAN_RANK, planFeatures } from "@/lib/entitlements";
import { getEntitlements } from "@/server/entitlements";
import { downgradeImpact, frDate } from "@/server/billing";
import { PlanChangeButton } from "@/components/billing/plan-change-button";
import { subscriptionBreakEvenCents } from "@/lib/pricing";
import { billingPortalAction, cancelDowngradeAction, rseOptionAction } from "@/app/actions/misc";

export const metadata = { title: "Mon abonnement" };

const PLAN_LABEL: Record<string, string> = PLAN_LABELS;
const SOURCE_LABEL: Record<string, string> = { user: "par vous", stripe: "Stripe", admin: "par l'équipe La Bonne Chute", cron: "échéance" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireOrg();
  const org = ctx.org;
  const db = await getDb();
  const [plans, s, monthly, changes] = await Promise.all([
    getPlans(),
    getSettings(),
    db.query<{ m: string; sales: string; commission: string }>(
      `select to_char(coalesce(released_at, paid_at), 'YYYY-MM') as m, sum(lot_price_cents) as sales, sum(seller_commission_cents) as commission
       from transactions where seller_org_id = $1 and paid_at is not null and status not in ('annule','rembourse')
         and coalesce(released_at, paid_at) > now() - interval '12 months' group by 1`,
      [org.id],
    ),
    db.query<{ created_at: string; details: { plan?: string; to?: string; from?: string; source?: string; effective_at?: string; enabled?: boolean; simulated?: boolean; reason?: string } | null; action: string }>(
      "select created_at, details, action from audit_log where organization_id = $1 and action like 'subscription.%' order by created_at desc limit 12",
      [org.id],
    ),
  ]);
  const ent = await getEntitlements(org);
  const eff = ent.plan;
  // Date d'effet d'une descente : fin de la période payée (ou de l'essai).
  const periodEnd = [org.current_period_end, ent.trialEndsAt].filter(Boolean).map((d) => new Date(d!)).find((d) => d.getTime() > nowMs());
  const downgradeDate = frDate(periodEnd ?? new Date(nowMs() + 30 * 86400_000));
  const ess = plans.find((p) => p.code === "essentiel");
  const vol = plans.find((p) => p.code === "volume");
  const rate = Number(ess?.seller_commission_rate ?? 0.06);
  const volCents = Number(vol?.monthly_price_cents ?? 0);
  const be = subscriptionBreakEvenCents(volCents, rate);
  const by = new Map(monthly.map((r) => [r.m, r]));
  const months = last12Months().map((m) => ({ label: m.label, sales: Number(by.get(m.key)?.sales ?? 0), commission: Number(by.get(m.key)?.commission ?? 0) }));
  const active = months.filter((m) => m.sales > 0);
  const avgSales = active.length ? Math.round(active.reduce((a, m) => a + m.sales, 0) / active.length) : 0;
  const recommended = avgSales > be ? "volume" : "essentiel";
  const firstFree = Boolean(s.first_month_free);

  const features: { label: string; get: (p: (typeof plans)[number]) => React.ReactNode }[] = [
    { label: "Abonnement", get: (p) => (Number(p.monthly_price_cents) > 0 ? `${eur(p.monthly_price_cents, { decimals: false })}/mois` : "0 €") },
    { label: "Commission vendeur", get: (p) => `${Math.round(Number(p.seller_commission_rate) * 100)} %` },
    { label: "Frais d'installation", get: (p) => (Number(p.setup_fee_cents) > 0 ? `${eur(p.setup_fee_cents, { decimals: false })} à l'activation du connecteur ERP` : <Minus aria-label="aucun" className="h-4 w-4 text-text-3" />) },
    { label: "Certificat d'impact", get: (p) => (p.rse_level === "complet" ? "Complet (CO2, PDF appels d'offres)" : "Simple (tonnes)") },
    { label: "Prévisions d'approvisionnement et suivi des sources (IA)", get: (p) => (p.code === "connecte" ? <Check aria-label="inclus" className="h-4 w-4 text-success" /> : <Minus aria-label="non inclus" className="h-4 w-4 text-text-3" />) },
    { label: "Documents et registre automatiques", get: () => <Check aria-label="inclus" className="h-4 w-4 text-success" /> },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Commun"
        title="Mon abonnement"
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-2">
            Formule actuelle : <strong>{plans.find((p) => p.code === eff)?.label}</strong>
            {ent.inTrial && <Badge tone="green">essai jusqu&apos;au {dateFr(ent.trialEndsAt)}</Badge>}
            {ent.inGrace && <Badge tone="red">paiement en attente</Badge>}
            {ent.pendingPlan && <Badge tone="orange">passage à {PLAN_LABELS[ent.pendingPlan]} le {frDate(ent.pendingPlanEffectiveAt!)}</Badge>}
          </span>
        }
      />
      <Flash sp={sp} />
      {!isStripeEnabled() && <Alert tone="info">Mode démonstration : les changements de formule sont simulés (aucune clé Stripe), avec les mêmes règles qu&apos;en réel.</Alert>}
      {ent.pendingPlan && (
        <Alert tone="orange">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex-1">
              <strong>Vous gardez {PLAN_LABELS[eff]} jusqu&apos;au {frDate(ent.pendingPlanEffectiveAt!)}.</strong> Ensuite : formule {PLAN_LABELS[ent.pendingPlan]}
              {downgradeImpact(eff, ent.pendingPlan).length > 0 && <> ({downgradeImpact(eff, ent.pendingPlan).join(", ")} suspendus)</>}.
              {ent.canForecast && !planFeatures(ent.pendingPlan).includes("forecast") && (
                <> Vous perdrez l&apos;accès aux prévisions le {new Date(ent.pendingPlanEffectiveAt!).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })} ; vos besoins et sources suivies sont conservés.</>
              )}
            </span>
            <form action={cancelDowngradeAction}><Button variant="secondary">Annuler ce changement</Button></form>
          </div>
        </Alert>
      )}
      {ent.inGrace && (
        <Alert tone="red">
          <strong>Paiement de l&apos;abonnement refusé.</strong> Mettez à jour votre moyen de paiement avant le {frDate(ent.graceUntil!)} : sans régularisation, votre organisation repassera en Essentiel (commission vendeur {Math.round(rate * 100)} %).
        </Alert>
      )}
      <Card className="grid gap-3 text-sm md:grid-cols-2">
        <p><strong>Commission vendeur</strong> — prélevée sur vos ventes : <strong className="tabular">{Math.round(ent.sellerCommissionRate * 100)} %</strong> avec votre formule actuelle. C&apos;est elle qui dépend de la formule (6 % Essentiel, 0 % Volume et Connecté).</p>
        <p><strong>Frais de service acheteur</strong> — <strong className="tabular">{Math.round(ent.buyerFeeRate * 100)} %</strong> ajoutés au prix affiché et payés par l&apos;acheteur, <em>quelle que soit votre formule</em>. Ils n&apos;apparaissent pas dans votre net vendeur.</p>
      </Card>

      {/* Comparateur de formules */}
      <div className="grid gap-4 md:grid-cols-3">
        {plans.map((p) => {
          const current = p.code === eff;
          const reco = p.code === recommended && !current;
          return (
            <Card key={p.code} className={clsx("edge lift relative flex flex-col gap-4", current && "border-accent ring-1 ring-accent")}>
              {(current || reco) && (
                <span className={clsx("absolute -top-3 left-4 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold", current ? "bg-accent text-on-accent" : "bg-success text-on-accent")}>
                  {current ? <Check aria-hidden className="h-3 w-3" /> : <Sparkles aria-hidden className="h-3 w-3" />}
                  {current ? "Formule actuelle" : "Recommandée pour vous"}
                </span>
              )}
              <div>
                <h2 className="font-display text-xl font-bold">{p.label}</h2>
                <p className="text-sm text-text-2">{p.entry_door}</p>
              </div>
              <p className="tabular font-display text-3xl font-bold">
                {eur(p.monthly_price_cents, { decimals: false })}
                <span className="text-sm font-normal text-text-2"> /mois</span>
              </p>
              <dl className="flex flex-col divide-y divide-line text-sm">
                {features.map((f) => (
                  <div key={f.label} className="flex items-center justify-between gap-3 py-2">
                    <dt className="text-text-2">{f.label}</dt>
                    <dd className="text-right font-medium">{f.get(p)}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-auto">
                {current ? (
                  <p className="text-center text-sm text-text-3">Vous êtes sur cette formule.</p>
                ) : ent.pendingPlan === p.code ? (
                  <p className="text-center text-sm text-text-2">Programmée le {frDate(ent.pendingPlanEffectiveAt!)}.</p>
                ) : (
                  <PlanChangeButton
                    plan={p.code}
                    label={p.label}
                    downgrade={PLAN_RANK[p.code] < PLAN_RANK[eff]}
                    lost={downgradeImpact(eff, p.code)}
                    effectiveDateLabel={downgradeDate}
                    currentLabel={PLAN_LABELS[eff]}
                    firstFree={firstFree && !org.trial_used}
                  />
                )}
              </div>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <Section title="Simulateur de seuil">
            <p className="-mt-1 text-sm text-text-2">
              {avgSales > 0 ? <>Calé sur vos ventes moyennes : <strong className="tabular">{eur(avgSales, { decimals: false })}</strong> par mois actif.</> : "Faites glisser pour estimer vos ventes mensuelles."}
            </p>
            <ThresholdSimulator volumeMonthlyCents={volCents} commissionRate={rate} initialSalesCents={avgSales || 150000} />
          </Section>
        </Card>
        <Card>
          <Section title="Commissions payées, 12 mois">
            <Bars values={months.map((m) => m.commission / 100)} labels={months.map((m) => m.label)} format={(n) => `${Math.round(n)} €`} />
            <p className="text-sm text-text-2">
              Total : <strong className="tabular">{eur(months.reduce((a, m) => a + m.commission, 0), { decimals: false })}</strong> de commission sur{" "}
              <span className="tabular">{eur(months.reduce((a, m) => a + m.sales, 0), { decimals: false })}</span> de ventes.
            </p>
          </Section>
        </Card>
      </div>

      {eff === "essentiel" && (
        <Card className="flex flex-wrap items-center gap-4">
          <div className="flex-1">
            <h2 className="font-display font-semibold">Option certificat RSE complet seul — {eur(Number(s.rse_option_monthly_cents), { decimals: false })}/mois</h2>
            <p className="text-sm text-text-2">Tonnes, CO2 évité (si facteurs renseignés) et rapport PDF pour vos appels d&apos;offres, sans changer de formule.</p>
          </div>
          <form action={rseOptionAction}>
            <input type="hidden" name="enabled" value={org.rse_option ? "0" : "1"} />
            <Button variant="secondary">{org.rse_option ? "Désactiver l'option" : "Activer l'option"}</Button>
          </form>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <Section title={<span className="inline-flex items-center gap-2"><History aria-hidden className="h-5 w-5 text-accent" /> Historique</span>}>
            {changes.length === 0 ? (
              <p className="text-sm text-text-2">Aucun changement de formule pour l&apos;instant.</p>
            ) : (
              <ol className="relative flex flex-col gap-3 border-l border-line pl-4 text-sm">
                {changes.map((c, i) => (
                  <li key={i} className="relative">
                    <span aria-hidden className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-accent" />
                    <span className="tabular text-text-3">{dateFr(c.created_at, true)}</span>{" "}
                    {c.action === "subscription.change" ? (
                      <>{c.details?.from && <>{PLAN_LABEL[c.details.from]} → </>}<strong>{PLAN_LABEL[c.details?.to ?? c.details?.plan ?? ""] ?? c.details?.plan}</strong></>
                    ) : c.action === "subscription.downgrade_scheduled" ? (
                      <>Passage à <strong>{PLAN_LABEL[c.details?.to ?? ""]}</strong> programmé{c.details?.effective_at && <> au {frDate(c.details.effective_at)}</>}</>
                    ) : c.action === "subscription.downgrade_cancelled" ? (
                      <>Changement programmé annulé</>
                    ) : c.action === "subscription.past_due" ? (
                      <>Paiement refusé : période de grâce</>
                    ) : (
                      <>Option RSE {c.details?.enabled ? "activée" : "désactivée"}</>
                    )}
                    {c.details?.source && <span className="text-text-3"> — {SOURCE_LABEL[c.details.source] ?? c.details.source}</span>}
                    {c.details?.reason && <span className="text-text-3"> (motif : {c.details.reason})</span>}
                    {c.details?.simulated && <span className="text-text-3"> (simulé)</span>}
                  </li>
                ))}
              </ol>
            )}
          </Section>
        </Card>
        <Card className="flex flex-col justify-between gap-3">
          <p className="flex items-start gap-2 text-sm"><CreditCard aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-accent" /> Factures d&apos;abonnement, moyen de paiement, résiliation : portail client Stripe. Aucune donnée de carte ne transite par nos serveurs.</p>
          <form action={billingPortalAction}><Button variant="secondary" className="w-full">Ouvrir le portail de facturation</Button></form>
        </Card>
      </div>
    </div>
  );
}
