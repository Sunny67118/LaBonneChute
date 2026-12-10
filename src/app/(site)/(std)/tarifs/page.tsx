import { getPlans, getSettings } from "@/server/settings";
import { ButtonLink, Card, PageHeader } from "@/components/ui";
import { SavingsSimulator } from "@/components/savings-simulator";
import { eur } from "@/lib/format";
import { PLAN_FEATURE_LABELS, type Feature } from "@/lib/entitlements";

export const metadata = { title: "Tarifs" };

const FEATURES: Record<string, Feature[]> = {
  essentiel: ["entry_photo", "rse_simple"],
  volume: ["entry_photo", "entry_excel", "rse_complete", "zero_seller_commission"],
  connecte: ["entry_photo", "entry_excel", "entry_api", "webhooks", "forecast", "rse_complete", "zero_seller_commission"],
};

export default async function Page() {
  const plans = await getPlans();
  const s = await getSettings();
  const ess = plans.find((p) => p.code === "essentiel");
  const vol = plans.find((p) => p.code === "volume");
  return (
    <div>
      <PageHeader title="Tarifs" subtitle="Grille indicative, à valider auprès des usines. Inscription et dépôt d'annonces gratuits pour tous." />
      <div className="grid gap-4 md:grid-cols-3">
        {plans.map((p) => (
          <Card key={p.code} className={p.code === "volume" ? "border-2 border-orange" : ""}>
            <h2 className="text-xl font-bold">{p.label}</h2>
            <p className="text-sm text-muted">Porte d&apos;entrée : {p.entry_door}</p>
            <p className="mt-3 text-3xl font-extrabold">{eur(p.monthly_price_cents, { decimals: false })}<span className="text-base font-normal text-muted">/mois</span></p>
            {Number(p.setup_fee_cents) > 0 && <p className="text-sm">+ {eur(p.setup_fee_cents, { decimals: false })} d&apos;installation (une fois, facturés seulement à l&apos;activation du connecteur ERP)</p>}
            <p className="mt-2 font-semibold">Commission vendeur : {Math.round(Number(p.seller_commission_rate) * 100)} %</p>
            <ul className="mt-3 list-disc pl-5 text-sm">
              {FEATURES[p.code].map((f) => <li key={f}>{PLAN_FEATURE_LABELS[f]}</li>)}
            </ul>
            {p.code !== "essentiel" && Boolean(s.first_month_free) && <p className="mt-3 text-sm font-semibold text-green">Premier mois offert</p>}
          </Card>
        ))}
      </div>
      <Card className="mt-4 text-sm">
        <p><strong>Acheteurs :</strong> pas d&apos;abonnement, inscription et alertes gratuites. Frais de service de {Math.round(Number(s.buyer_fee_rate) * 100)} % ajoutés au prix affiché (ex. lot à 1 000 € → 1 060 €).</p>
        <p className="mt-1"><strong>Option certificat RSE complet seul</strong> (formule Essentiel) : {eur(Number(s.rse_option_monthly_cents), { decimals: false })}/mois.</p>
        <p className="mt-1"><strong>Livraison :</strong> facturée au prix du transporteur partenaire, sans marge. Enlèvement direct gratuit.</p>
      </Card>
      <h2 className="mb-3 mt-8 text-xl font-bold">Simulateur</h2>
      <Card><SavingsSimulator volumeMonthlyCents={Number(vol?.monthly_price_cents ?? 0)} commissionRate={Number(ess?.seller_commission_rate ?? 0.06)} /></Card>
      <div className="mt-6"><ButtonLink href="/inscription">Commencer gratuitement</ButtonLink></div>
    </div>
  );
}
