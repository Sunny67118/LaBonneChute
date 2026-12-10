import { Lock } from "lucide-react";
import { Card } from "@/components/ui";
import { UpgradeDrawer } from "@/components/declare/upgrade-drawer";
import { getPlans } from "@/server/settings";
import { getPricingGrid } from "@/server/entitlements";
import { PLAN_FEATURE_LABELS, planFeatures } from "@/lib/entitlements";
import { eur } from "@/lib/format";

const BENEFITS = ["Sachez quand votre prochaine matière arrive.", "Évitez les ruptures.", "Sachez quand compléter avec du neuf."];

/**
 * Aperçu verrouillé (N2) : jamais une erreur, jamais un chiffre réel. L'image floutée est un dessin de
 * démonstration fixe (aucune donnée de l'utilisateur ni d'un vendeur). Bouton : changement de formule en
 * contexte, l'outil se déverrouille sur place.
 */
export async function ForecastLocked({ canChange, compact = false, title = "Prévisions d'approvisionnement" }: { canChange: boolean; compact?: boolean; title?: string }) {
  const [plans, grid] = await Promise.all([getPlans(), getPricingGrid()]);
  const p = plans.find((x) => x.code === "connecte");
  const price = `${eur(Number(p?.monthly_price_cents ?? 0), { decimals: false })} / mois${Number(p?.setup_fee_cents ?? 0) > 0 ? ` (+ ${eur(Number(p!.setup_fee_cents), { decimals: false })} d'installation, seulement si vous branchez votre ERP)` : ""}`;
  const drawer = (
    <UpgradeDrawer
      plan="connecte"
      planLabel="Connecté"
      cta="Passer à Connecté"
      priceLabel={price}
      features={planFeatures("connecte", grid).map((f) => PLAN_FEATURE_LABELS[f])}
      canChange={canChange}
      effect="Effet immédiat : l'outil se déverrouille ici même, sans recharger. Vos besoins et sources suivies sont conservés."
    />
  );
  if (compact)
    return (
      <div className="relative overflow-hidden rounded-xl border border-dashed border-line p-4">
        <div aria-hidden className="pointer-events-none select-none blur-[3px]"><PreviewArt small /></div>
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-bg-2/70 p-3 text-center">
          <p className="flex items-center gap-1.5 text-sm font-semibold"><Lock aria-hidden className="h-4 w-4 text-accent" /> {title} : inclus dans Connecté</p>
          {drawer}
        </div>
      </div>
    );
  return (
    <Card className="grid gap-6 p-6 md:grid-cols-[1fr_1fr] md:items-center">
      <div className="flex flex-col items-start gap-4">
        <span className="inline-flex items-center gap-2 rounded-full bg-bg-3 px-3 py-1 text-xs font-semibold"><Lock aria-hidden className="h-3.5 w-3.5 text-accent" /> Inclus dans la formule Connecté</span>
        <h2 className="font-display text-2xl font-bold">{title}</h2>
        <ul className="flex flex-col gap-2 text-base">
          {BENEFITS.map((b, i) => (
            <li key={b} className="flex items-center gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent/15 text-sm font-bold text-accent">{i + 1}</span>{b}</li>
          ))}
        </ul>
        {drawer}
        <p className="text-xs text-text-3">Sans engagement de durée. Vous gardez la fiabilité des sources et « Suivre cette source » dans toutes les formules.</p>
      </div>
      <figure className="relative overflow-hidden rounded-xl border border-line bg-bg-1 p-4">
        <div aria-hidden className="pointer-events-none select-none blur-[2px]"><PreviewArt /></div>
        <figcaption className="absolute left-3 top-3 rounded-full bg-warning/20 px-2.5 py-0.5 text-xs font-semibold text-warning">Données de démonstration — aperçu</figcaption>
      </figure>
    </Card>
  );
}

/** Dessin fixe de l'outil (verdict, jauge, courbe) : illustration, aucune donnée réelle. */
function PreviewArt({ small = false }: { small?: boolean }) {
  return (
    <svg viewBox="0 0 320 200" className={small ? "h-28 w-full" : "w-full"} role="img" aria-label="Aperçu de l'outil : verdict, jauge de couverture et courbe prévue">
      <rect x="8" y="8" width="304" height="34" rx="8" fill="var(--success)" fillOpacity="0.15" />
      <circle cx="26" cy="25" r="7" fill="var(--success)" />
      <rect x="42" y="19" width="180" height="6" rx="3" fill="var(--text-2)" />
      <rect x="42" y="29" width="120" height="5" rx="2.5" fill="var(--text-3)" />
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(${8 + i * 104} 52)`}>
          <rect width="96" height="54" rx="8" fill="var(--bg-2)" stroke="var(--line)" />
          <rect x="10" y="12" width="50" height="5" rx="2.5" fill="var(--text-3)" />
          <rect x="10" y="26" width="36" height="14" rx="3" fill={["var(--success)", "var(--info)", "var(--warning)"][i]} fillOpacity="0.8" />
        </g>
      ))}
      <path d="M16 186 C 80 170, 120 160, 160 150 S 250 128, 304 118 L 304 190 L 16 190 Z" fill="var(--accent-buy)" fillOpacity="0.35" />
      <path d="M16 182 L 304 132" stroke="var(--danger)" strokeWidth="2" />
      <path d="M16 176 C 90 150, 160 135, 304 100" stroke="var(--text-2)" strokeDasharray="3 3" fill="none" />
    </svg>
  );
}
