import { requireOrg } from "@/server/auth";
import { getPlans, getSettings } from "@/server/settings";
import { isStripeEnabled } from "@/server/stripe";
import { Alert, Badge, Button, Card, Flash, PageHeader } from "@/components/ui";
import { SavingsSimulator } from "@/components/savings-simulator";
import { dateFr, eur } from "@/lib/format";
import { effectivePlan } from "@/lib/entitlements";
import { billingPortalAction, changePlanAction, rseOptionAction } from "@/app/actions/misc";

export const metadata = { title: "Mon abonnement" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireOrg();
  const org = ctx.org;
  const [plans, s] = await Promise.all([getPlans(), getSettings()]);
  const eff = effectivePlan(org);
  const ess = plans.find((p) => p.code === "essentiel");
  const vol = plans.find((p) => p.code === "volume");
  return (
    <div>
      <PageHeader title="Mon abonnement" subtitle={<>Formule actuelle : <strong>{plans.find((p) => p.code === eff)?.label}</strong> {org.subscription_status === "trialing" && <Badge tone="green">essai jusqu&apos;au {dateFr(org.subscription_trial_ends_at)}</Badge>} {org.plan !== eff && <Badge tone="red">abonnement {org.subscription_status}</Badge>}</>} />
      <Flash sp={sp} />
      {!isStripeEnabled() && <div className="mb-4"><Alert>Mode démonstration : les changements de formule sont simulés (aucune clé Stripe).</Alert></div>}
      <div className="grid gap-4 md:grid-cols-3">
        {plans.map((p) => (
          <Card key={p.code} className={p.code === eff ? "border-2 border-green" : ""}>
            <h2 className="text-lg font-bold">{p.label}</h2>
            <p className="text-sm text-muted">{p.entry_door}</p>
            <p className="mt-2 text-2xl font-extrabold">{eur(p.monthly_price_cents, { decimals: false })}<span className="text-sm font-normal">/mois</span></p>
            {Number(p.setup_fee_cents) > 0 && <p className="text-xs">+ {eur(p.setup_fee_cents, { decimals: false })} d&apos;installation</p>}
            <p className="text-sm">Commission vendeur {Math.round(Number(p.seller_commission_rate) * 100)} % — certificat {p.rse_level}</p>
            {p.code === eff ? <Badge tone="green" className="mt-3">Formule actuelle</Badge> : (
              <form action={changePlanAction} className="mt-3"><input type="hidden" name="plan" value={p.code} /><Button variant={p.code === "essentiel" ? "secondary" : "primary"} className="w-full">{p.code === "essentiel" ? "Revenir à Essentiel" : `Passer à ${p.label}`}{p.code !== "essentiel" && Boolean(s.first_month_free) ? " (1er mois offert)" : ""}</Button></form>
            )}
          </Card>
        ))}
      </div>
      {eff === "essentiel" && (
        <Card className="mt-4">
          <h2 className="font-bold">Option certificat RSE complet seul — {eur(Number(s.rse_option_monthly_cents), { decimals: false })}/mois</h2>
          <p className="text-sm text-muted">Tonnes, CO2 évité (si facteurs renseignés) et rapport PDF pour vos appels d&apos;offres, sans changer de formule.</p>
          <form action={rseOptionAction} className="mt-3"><input type="hidden" name="enabled" value={org.rse_option ? "0" : "1"} /><Button variant="secondary">{org.rse_option ? "Désactiver l'option" : "Activer l'option"}</Button></form>
        </Card>
      )}
      <Card className="mt-4">
        <h2 className="mb-3 font-bold">Simulateur de seuil</h2>
        <SavingsSimulator volumeMonthlyCents={Number(vol?.monthly_price_cents ?? 0)} commissionRate={Number(ess?.seller_commission_rate ?? 0.06)} />
      </Card>
      <Card className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">Factures, moyen de paiement, résiliation : portail client Stripe.</p>
        <form action={billingPortalAction}><Button variant="secondary">Ouvrir le portail de facturation</Button></form>
      </Card>
    </div>
  );
}
