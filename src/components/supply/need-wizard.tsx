"use client";
import { useState } from "react";
import clsx from "clsx";
import { ArrowLeft } from "lucide-react";

/**
 * Création d'un besoin en 3 questions (N3) : matière (modèles prêts à l'emploi), quantité et rythme, distance.
 * Les réglages avancés (tolérance, délai de réaction, part captable, alertes) gardent des valeurs prudentes
 * par défaut et restent modifiables ensuite (« Modifier » sur la fiche du besoin).
 */
const TEMPLATES = [
  { key: "acier", name: "Acier pour l'atelier", material: "acier", qty: 2000 },
  { key: "inox", name: "Inox", material: "inox", qty: 500 },
  { key: "aluminium", name: "Aluminium", material: "aluminium", qty: 500 },
  { key: "bois", name: "Bois pour le mobilier", material: "bois", qty: 1500 },
  { key: "plastique", name: "Plaques plastique", material: "plastique", qty: 300 },
  { key: "cuivre", name: "Cuivre et laiton", material: "cuivre_laiton", qty: 200 },
];
const RHYTHMS = [
  { weeks: 1, label: "par semaine" },
  { weeks: 2, label: "toutes les 2 semaines" },
  { weeks: 4, label: "par mois" },
  { weeks: 13, label: "par trimestre" },
];
const RADII = [
  { km: 20, label: "20 km", hint: "tout près" },
  { km: 50, label: "50 km", hint: "conseillé" },
  { km: 80, label: "80 km", hint: "toute l'Alsace ou presque" },
  { km: 150, label: "150 km", hint: "au-delà" },
];

export function NeedWizard({ action }: { action: (fd: FormData) => Promise<void> }) {
  const [step, setStep] = useState(0);
  const [tpl, setTpl] = useState<(typeof TEMPLATES)[number] | null>(null);
  const [qty, setQty] = useState("");
  const [weeks, setWeeks] = useState(4);
  const [km, setKm] = useState(50);
  const qtyN = Number(qty.replace(",", "."));
  const title = ["Quelle matière vous faut-il ?", "Combien en consommez-vous ?", "Jusqu'où pouvez-vous aller la chercher ?"][step];
  return (
    <form action={action} className="flex flex-col gap-4" aria-labelledby="wizard-title">
      <div className="flex items-center gap-3">
        {step > 0 && (
          <button type="button" onClick={() => setStep(step - 1)} className="grid h-9 w-9 place-items-center rounded-lg border border-line hover:bg-bg-3" aria-label="Question précédente">
            <ArrowLeft aria-hidden className="h-4 w-4" />
          </button>
        )}
        <div>
          <p className="text-xs text-text-3">Question {step + 1} sur 3</p>
          <h2 id="wizard-title" className="font-display text-lg font-semibold">{title}</h2>
        </div>
      </div>

      {step === 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {TEMPLATES.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setTpl(t);
                setQty(String(t.qty));
                setStep(1);
              }}
              className={clsx("rounded-xl border p-3 text-left text-sm font-semibold transition-colors hover:border-line-strong", tpl?.key === t.key ? "border-accent" : "border-line")}
            >
              {t.name}
            </button>
          ))}
        </div>
      )}

      {step === 1 && (
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm">
            Quantité (kg)
            <input
              inputMode="decimal"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="rounded-xl border border-line bg-bg-1 px-3 py-2 text-lg"
              aria-describedby="qty-hint"
            />
          </label>
          <p id="qty-hint" className="text-xs text-text-2">Un ordre de grandeur suffit : vous pourrez l&apos;ajuster.</p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Rythme">
            {RHYTHMS.map((r) => (
              <button key={r.weeks} type="button" role="radio" aria-checked={weeks === r.weeks} onClick={() => setWeeks(r.weeks)} className={clsx("rounded-full border px-3 py-1.5 text-sm", weeks === r.weeks ? "border-accent bg-accent/10 font-semibold" : "border-line")}>
                {r.label}
              </button>
            ))}
          </div>
          <button type="button" disabled={!(qtyN > 0)} onClick={() => setStep(2)} className="self-start rounded-xl bg-accent px-4 py-2 font-semibold text-on-accent disabled:opacity-40">
            Continuer
          </button>
        </div>
      )}

      {step === 2 && tpl && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Distance">
            {RADII.map((r) => (
              <button key={r.km} type="button" role="radio" aria-checked={km === r.km} onClick={() => setKm(r.km)} className={clsx("rounded-xl border p-3 text-left text-sm", km === r.km ? "border-accent bg-accent/10" : "border-line")}>
                <span className="block font-semibold">{r.label}</span>
                <span className="text-xs text-text-2">{r.hint}</span>
              </button>
            ))}
          </div>
          <input type="hidden" name="name" value={tpl.name} />
          <input type="hidden" name="material" value={tpl.material} />
          <input type="hidden" name="qty_kg_per_period" value={String(qtyN)} />
          <input type="hidden" name="period_weeks" value={String(weeks)} />
          <input type="hidden" name="radius_km" value={String(km)} />
          <input type="hidden" name="reaction_days" value="10" />
          <input type="hidden" name="tolerance_pct" value="10" />
          {["missing", "regularity", "new_source", "coverage", "dominant"].map((k) => <input key={k} type="hidden" name={`alert_${k}`} value="on" />)}
          <button className="self-start rounded-xl bg-accent px-4 py-2 font-semibold text-on-accent">Créer mon besoin</button>
        </div>
      )}
    </form>
  );
}
