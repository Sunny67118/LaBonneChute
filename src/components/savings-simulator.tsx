"use client";
import { useState } from "react";
import { compareWithRecycler, subscriptionBreakEvenCents } from "@/lib/pricing";
import { eur } from "@/lib/format";
import { Field, Input } from "./ui";

/** Simulateur : gain vs ferrailleur, et seuil de rentabilité de l'abonnement Volume. */
export function SavingsSimulator({ volumeMonthlyCents, commissionRate }: { volumeMonthlyCents: number; commissionRate: number }) {
  const [tonnes, setTonnes] = useState(20);
  const [rec, setRec] = useState({ min: 110, max: 190 });
  const [sale, setSale] = useState({ min: 300, max: 600 });
  const c = compareWithRecycler(tonnes, rec, sale, commissionRate);
  const be = subscriptionBreakEvenCents(volumeMonthlyCents, commissionRate);
  const n = (v: string) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2"><Field label="Tonnes de chutes par an" htmlFor="t"><Input id="t" type="number" min={0} value={tonnes} onChange={(e) => setTonnes(n(e.target.value))} /></Field></div>
        <Field label="Ferrailleur min (€/t)" htmlFor="rmin"><Input id="rmin" type="number" value={rec.min} onChange={(e) => setRec({ ...rec, min: n(e.target.value) })} /></Field>
        <Field label="Ferrailleur max (€/t)" htmlFor="rmax"><Input id="rmax" type="number" value={rec.max} onChange={(e) => setRec({ ...rec, max: n(e.target.value) })} /></Field>
        <Field label="Vente min (€/t)" htmlFor="smin"><Input id="smin" type="number" value={sale.min} onChange={(e) => setSale({ ...sale, min: n(e.target.value) })} /></Field>
        <Field label="Vente max (€/t)" htmlFor="smax"><Input id="smax" type="number" value={sale.max} onChange={(e) => setSale({ ...sale, max: n(e.target.value) })} /></Field>
      </div>
      <div className="rounded-xl bg-background p-4 text-sm" aria-live="polite">
        <p>Au ferrailleur : <strong>{eur(c.recyclerCents.min, { decimals: false })} à {eur(c.recyclerCents.max, { decimals: false })}</strong></p>
        <p>Vente via La Bonne Chute : {eur(c.saleCents.min, { decimals: false })} à {eur(c.saleCents.max, { decimals: false })}</p>
        <p>Commission ({Math.round(commissionRate * 100)} %) : {eur(c.commissionCents.min, { decimals: false })} à {eur(c.commissionCents.max, { decimals: false })}</p>
        <p>Net : <strong>{eur(c.netCents.min, { decimals: false })} à {eur(c.netCents.max, { decimals: false })}</strong></p>
        <p className="mt-2 text-lg font-bold text-green">Gain : {eur(c.gainCents.min, { decimals: false })} à {eur(c.gainCents.max, { decimals: false })} / an</p>
        <p className="mt-3 text-xs text-muted">L&apos;abonnement Volume ({eur(volumeMonthlyCents, { decimals: false })}/mois, 0 % de commission) devient plus rentable que la commission à partir de <strong>{eur(be, { decimals: false })} de ventes par mois</strong>.</p>
      </div>
    </div>
  );
}
