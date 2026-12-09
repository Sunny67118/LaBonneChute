"use client";
import { useId, useState } from "react";
import { compareWithRecycler, subscriptionBreakEvenCents } from "@/lib/pricing";
import { eur } from "@/lib/format";

function Slider({ label, value, min, max, step, unit, onChange }: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 flex items-baseline justify-between text-sm">
        <span className="text-text-2">{label}</span>
        <span className="tabular font-display text-lg font-semibold">{value.toLocaleString("fr-FR")} {unit}</span>
      </label>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
    </div>
  );
}

/** Simulateur : gain annuel vs ferrailleur (curseurs), et seuil de rentabilité de l'abonnement Volume. */
export function SavingsSimulator({ volumeMonthlyCents, commissionRate }: { volumeMonthlyCents: number; commissionRate: number }) {
  const [tonnes, setTonnes] = useState(20);
  const [recMid, setRecMid] = useState(150);
  const [saleMid, setSaleMid] = useState(450);
  const rec = { min: Math.max(0, recMid - 40), max: recMid + 40 };
  const sale = { min: Math.max(0, saleMid - 150), max: saleMid + 150 };
  const c = compareWithRecycler(tonnes, rec, sale, commissionRate);
  const be = subscriptionBreakEvenCents(volumeMonthlyCents, commissionRate);
  const max = Math.max(c.netCents.max, c.recyclerCents.max, 1);
  const rows = [
    { label: "Au ferrailleur", min: c.recyclerCents.min, max: c.recyclerCents.max, color: "var(--text-3)" },
    { label: "Avec La Bonne Chute (net)", min: c.netCents.min, max: c.netCents.max, color: "var(--accent-sell)" },
  ];
  return (
    <div className="grid gap-8 md:grid-cols-[1fr_1.1fr]">
      <div className="flex flex-col gap-5">
        <Slider label="Tonnes de chutes par an" value={tonnes} min={1} max={200} step={1} unit="t" onChange={setTonnes} />
        <Slider label="Prix ferrailleur (milieu)" value={recMid} min={40} max={400} step={10} unit="€/t" onChange={setRecMid} />
        <Slider label="Prix de revente (milieu)" value={saleMid} min={150} max={900} step={10} unit="€/t" onChange={setSaleMid} />
        <p className="text-xs text-text-3">Fourchettes : ferrailleur ± 40 €/t, revente ± 150 €/t. Commission {Math.round(commissionRate * 100)} % (formule Essentiel).</p>
      </div>
      <div className="flex flex-col gap-4" aria-live="polite">
        {rows.map((r) => (
          <div key={r.label}>
            <div className="mb-1 flex items-baseline justify-between text-sm">
              <span className="text-text-2">{r.label}</span>
              <span className="tabular font-display">{eur(r.min, { decimals: false })} à {eur(r.max, { decimals: false })}</span>
            </div>
            <div className="relative h-4 overflow-hidden rounded-full bg-bg-3">
              <div className="absolute inset-y-0 left-0 rounded-full opacity-40 transition-[width] duration-300" style={{ width: `${(r.max / max) * 100}%`, background: r.color }} />
              <div className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-300" style={{ width: `${(Math.max(0, r.min) / max) * 100}%`, background: r.color }} />
            </div>
          </div>
        ))}
        <div className="rounded-2xl border border-success/30 bg-success/10 p-4">
          <p className="text-sm text-text-2">Gain par an</p>
          <p className="tabular font-display text-3xl font-bold text-success">
            {eur(Math.min(c.gainCents.min, c.gainCents.max), { decimals: false })} à {eur(Math.max(c.gainCents.min, c.gainCents.max), { decimals: false })}
          </p>
        </div>
        <p className="text-xs text-text-3">
          L&apos;abonnement Volume ({eur(volumeMonthlyCents, { decimals: false })}/mois, 0 % de commission) devient plus rentable à partir de{" "}
          <strong className="tabular">{eur(be, { decimals: false })}</strong> de ventes par mois.
        </p>
      </div>
    </div>
  );
}
