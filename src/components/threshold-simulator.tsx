"use client";
import { useId, useState } from "react";
import clsx from "clsx";
import { eur } from "@/lib/format";
import { subscriptionBreakEvenCents } from "@/lib/pricing";

/**
 * Simulateur de seuil : coût mensuel Essentiel (commission) vs Volume (forfait, 0 % de commission)
 * selon le volume de ventes. La ligne verticale marque le seuil de rentabilité.
 */
export function ThresholdSimulator({ volumeMonthlyCents, commissionRate, initialSalesCents = 150000 }: { volumeMonthlyCents: number; commissionRate: number; initialSalesCents?: number }) {
  const id = useId();
  const be = subscriptionBreakEvenCents(volumeMonthlyCents, commissionRate);
  const maxSales = Math.max(Math.ceil((be * 2.2) / 50000) * 50000, 200000);
  const [sales, setSales] = useState(Math.min(Math.max(initialSalesCents, 0), maxSales));
  const commission = Math.round(sales * commissionRate);
  const better = commission > volumeMonthlyCents ? "volume" : "essentiel";
  const max = Math.max(commission, volumeMonthlyCents, 1);
  const bePct = Number.isFinite(be) ? (be / maxSales) * 100 : 100;
  return (
    <div className="flex flex-col gap-5">
      <div>
        <label htmlFor={id} className="mb-2 flex items-baseline justify-between text-sm">
          <span className="text-text-2">Vos ventes par mois</span>
          <span className="tabular font-display text-2xl font-bold">{eur(sales, { decimals: false })}</span>
        </label>
        <div className="relative">
          <input id={id} type="range" min={0} max={maxSales} step={5000} value={sales} onChange={(e) => setSales(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
          {Number.isFinite(be) && (
            <span aria-hidden className="pointer-events-none absolute -bottom-5 -translate-x-1/2 whitespace-nowrap text-[11px] text-text-3" style={{ left: `${bePct}%` }}>
              seuil {eur(be, { decimals: false })}
            </span>
          )}
        </div>
      </div>
      <div className="mt-3 flex flex-col gap-3" aria-live="polite">
        {[
          { k: "essentiel", label: `Essentiel — commission ${Math.round(commissionRate * 100)} %`, v: commission },
          { k: "volume", label: "Volume — forfait, 0 % de commission", v: volumeMonthlyCents },
        ].map((r) => (
          <div key={r.k}>
            <div className="mb-1 flex items-baseline justify-between text-sm">
              <span className={clsx(better === r.k ? "font-semibold" : "text-text-2")}>{r.label}</span>
              <span className="tabular font-display">{eur(r.v, { decimals: false })} / mois</span>
            </div>
            <div className="h-3 overflow-hidden rounded-full bg-bg-3">
              <div className={clsx("h-full rounded-full transition-[width] duration-300", better === r.k ? "bg-success" : "bg-text-3")} style={{ width: `${(r.v / max) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>
      <p className="rounded-xl bg-bg-1 p-3 text-sm">
        {better === "volume" ? (
          <>À ce volume, <strong>Volume vous fait économiser {eur(commission - volumeMonthlyCents, { decimals: false })} par mois</strong>.</>
        ) : (
          <>À ce volume, <strong>Essentiel reste le plus avantageux</strong> ({eur(volumeMonthlyCents - commission, { decimals: false })} de moins par mois).</>
        )}{" "}
        Volume devient rentable à partir de <strong className="tabular">{eur(be, { decimals: false })}</strong> de ventes mensuelles.
      </p>
    </div>
  );
}
