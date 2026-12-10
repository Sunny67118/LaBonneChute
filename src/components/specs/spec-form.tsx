"use client";
/**
 * Formulaire de fiche technique généré à partir des définitions (`spec_field_definitions`) : aucun champ codé en dur.
 * Sections repliables (obligatoires en haut), unités converties vers le SI, provenance par champ sensible,
 * jauge de complétude en direct et alertes de cohérence non bloquantes.
 */
import { useMemo, useState } from "react";
import clsx from "clsx";
import { AlertTriangle, BookOpen, ChevronDown, Plus, Trash2 } from "lucide-react";
import { AskChuti } from "../chuti/ask-chuti";
import {
  LEVEL_LABELS,
  PROVENANCES,
  SECTIONS,
  SELECTABLE_PROVENANCES,
  coherenceWarnings,
  computeCompleteness,
  convertUnit,
  findGrade,
  designationOf,
  isFilled,
  isRequired,
  normativeComposition,
  validateSpecs,
  type Bound,
  type FieldDef,
  type PlausibilityRange,
  type Provenance,
  type ProvenanceMap,
  type RefGrade,
  type Specs,
} from "@/lib/specs";
import { CompletenessGauge, ProvenanceBadge } from "./spec-bits";

export interface SpecFormProps {
  defs: FieldDef[];
  family: string;
  grades: RefGrade[];
  ranges: PlausibilityRange[];
  specs: Specs;
  provenance: ProvenanceMap;
  onChange: (specs: Specs, provenance: ProvenanceMap) => void;
  weightKg?: number | null;
  hasConfirmedCertificate?: boolean;
  /** Affiche les erreurs « obligatoire » (après une tentative de publication). */
  showRequired?: boolean;
}

const inputCls = "min-h-11 w-full rounded-[10px] border border-line bg-bg-1 px-3 text-base sm:text-sm focus:border-accent focus:outline-none";

export function SpecForm(p: SpecFormProps) {
  const { defs, specs, provenance } = p;
  const completeness = useMemo(
    () => computeCompleteness(defs, specs, provenance, { hasConfirmedCertificate: Boolean(p.hasConfirmedCertificate), family: p.family }),
    [defs, specs, provenance, p.hasConfirmedCertificate, p.family],
  );
  const warnings = useMemo(() => coherenceWarnings(defs, specs, { family: p.family, grades: p.grades, ranges: p.ranges, weightKg: p.weightKg }), [defs, specs, p.family, p.grades, p.ranges, p.weightKg]);
  const errors = useMemo(() => validateSpecs(defs, specs, { enforceRequired: Boolean(p.showRequired) }).errors, [defs, specs, p.showRequired]);
  const grade = findGrade(p.grades, p.family, designationOf(specs));

  const set = (key: string, v: unknown, prov?: Provenance) => {
    const next = { ...specs };
    const keep = isFilled(v) || (v != null && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length > 0);
    if (keep) next[key] = v;
    else delete next[key];
    const np = { ...provenance };
    if (prov) np[key] = prov;
    else if (np[key] === "ia" || np[key] === "normatif") np[key] = "declare"; // modifié à la main : la valeur devient déclarée
    if (!isFilled(v)) delete np[key];
    p.onChange(next, np);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="sticky top-16 z-10 -mx-1 rounded-xl border border-line bg-bg-2/95 p-3 backdrop-blur">
        <CompletenessGauge score={completeness.score} label={completeness.label} />
        {completeness.limited && <p className="mt-2 text-xs text-warning">Fiche incomplète : informations limitées pour la famille « Autre ».</p>}
        {completeness.suggestions.length > 0 && completeness.score < 100 && (
          <p className="mt-2 text-xs text-text-2">
            Pour progresser : {completeness.suggestions.slice(0, 3).map((s) => `${s.label} (+${s.gain} %)`).join(" · ")}
          </p>
        )}
      </div>
      {warnings.length > 0 && (
        <ul className="flex flex-col gap-1.5" aria-label="Alertes de cohérence">
          {warnings.map((w, i) => (
            <li key={i} className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/8 p-2 text-sm">
              <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-warning" /> {w.message}
            </li>
          ))}
        </ul>
      )}
      {SECTIONS.map((sec) => {
        const fields = defs.filter((d) => d.section === sec.code);
        if (!fields.length) return null;
        const req = fields.filter((d) => isRequired(d, specs));
        const missing = req.filter((d) => !isFilled(specs[d.key])).length;
        return (
          <details key={sec.code} open={sec.code === "identification" || sec.code === "dimensions" || missing > 0} className="group rounded-xl border border-line bg-bg-2">
            <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 font-display font-semibold">
              <ChevronDown aria-hidden className="h-4 w-4 transition-transform group-open:rotate-180" />
              {sec.label}
              <span className="ml-auto text-xs font-normal text-text-3">
                {fields.filter((d) => isFilled(specs[d.key])).length}/{fields.length} renseignés{missing ? ` · ${missing} obligatoire(s) manquant(s)` : ""}
              </span>
            </summary>
            <div className="grid gap-4 border-t border-line p-4 sm:grid-cols-2">
              {fields.map((d) => (
                <FieldInput
                  key={d.key}
                  def={d}
                  required={isRequired(d, specs)}
                  value={specs[d.key]}
                  provenance={provenance[d.key]}
                  error={errors.find((e) => e.key === d.key)?.message}
                  grades={p.grades.filter((g) => g.family === p.family || (p.family === "inox" && g.family === "inox"))}
                  onChange={(v, prov) => set(d.key, v, prov)}
                  onProvenance={(prov) => p.onChange(specs, { ...provenance, [d.key]: prov })}
                  normative={d.type === "composition" ? normativeComposition(grade) : null}
                  gradeName={grade?.designation}
                />
              ))}
            </div>
          </details>
        );
      })}
    </div>
  );
}

function FieldInput({
  def,
  required,
  value,
  provenance,
  error,
  grades,
  onChange,
  onProvenance,
  normative,
  gradeName,
}: {
  def: FieldDef;
  required: boolean;
  value: unknown;
  provenance?: Provenance;
  error?: string;
  grades: RefGrade[];
  onChange: (v: unknown, prov?: Provenance) => void;
  onProvenance: (p: Provenance) => void;
  normative: Record<string, Bound> | null;
  gradeName?: string;
}) {
  const id = `spec-${def.key}`;
  const [unit, setUnit] = useState(def.unit ?? "");
  const wide = ["composition", "multi"].includes(def.type);
  const fromSi = (v: number | null | undefined) => (v == null ? "" : String(convertUnit(v, def.unit, unit)));
  const toSi = (s: string) => (s.trim() === "" ? null : convertUnit(Number(s.replace(",", ".")), unit, def.unit));
  const unitSel =
    def.input_units.length > 1 ? (
      <select aria-label={`Unité — ${def.label_fr}`} value={unit} onChange={(e) => setUnit(e.target.value)} className="min-h-11 rounded-[10px] border border-line bg-bg-1 px-2 text-sm">
        {def.input_units.map((u) => <option key={u} value={u}>{u}</option>)}
      </select>
    ) : def.unit ? (
      <span className="grid min-h-11 place-items-center px-1 text-sm text-text-2">{def.unit}</span>
    ) : null;

  let control: React.ReactNode;
  switch (def.type) {
    case "number":
    case "percent":
      control = (
        <div className="flex gap-2">
          <input id={id} inputMode="decimal" type="text" className={inputCls} value={def.type === "percent" ? (value == null ? "" : String(value)) : fromSi(value as number)} onChange={(e) => onChange(def.type === "percent" ? (e.target.value === "" ? null : e.target.value.replace(",", ".")) : toSi(e.target.value))} />
          {def.type === "percent" ? <span className="grid min-h-11 place-items-center px-1 text-sm text-text-2">%</span> : unitSel}
        </div>
      );
      break;
    case "range": {
      const b = (value as Bound) ?? {};
      control = (
        <div className="flex items-center gap-2">
          <input id={id} aria-label={`${def.label_fr} minimum`} placeholder="min" inputMode="decimal" className={inputCls} value={fromSi(b.min)} onChange={(e) => onChange({ ...b, min: toSi(e.target.value) })} />
          <span aria-hidden className="text-text-3">à</span>
          <input aria-label={`${def.label_fr} maximum`} placeholder="max" inputMode="decimal" className={inputCls} value={fromSi(b.max)} onChange={(e) => onChange({ ...b, max: toSi(e.target.value) })} />
          {unitSel}
        </div>
      );
      break;
    }
    case "enum":
      control = (
        <select id={id} className={inputCls} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">— Choisir —</option>
          {def.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      );
      break;
    case "autocomplete": {
      const list = def.options.length ? def.options.map((o) => o.label) : grades.flatMap((g) => [g.designation, ...g.aliases]);
      control = (
        <>
          <input id={id} list={`${id}-list`} className={inputCls} value={(value as string) ?? ""} onChange={(e) => onChange(def.options.find((o) => o.label === e.target.value)?.value ?? e.target.value)} autoComplete="off" />
          <datalist id={`${id}-list`}>{list.map((x) => <option key={x} value={x} />)}</datalist>
        </>
      );
      break;
    }
    case "multi": {
      const arr = (value as string[]) ?? [];
      control = (
        <div className="flex flex-wrap gap-2" role="group" aria-labelledby={`${id}-label`}>
          {def.options.map((o) => {
            const on = arr.includes(o.value);
            return (
              <button
                key={o.value}
                type="button"
                aria-pressed={on}
                onClick={() => onChange(on ? arr.filter((x) => x !== o.value) : [...arr, o.value])}
                className={clsx("min-h-10 rounded-full border px-3 text-sm transition", on ? "border-accent bg-accent/12 font-semibold text-accent" : "border-line hover:bg-bg-3")}
              >
                {o.label}
              </button>
            );
          })}
        </div>
      );
      break;
    }
    case "boolean":
      control = (
        <div className="flex gap-2" role="radiogroup" aria-labelledby={`${id}-label`}>
          {[["Oui", true], ["Non", false]].map(([l, v]) => (
            <button key={String(l)} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(value === v ? null : v)} className={clsx("min-h-10 flex-1 rounded-[10px] border text-sm", value === v ? "border-accent bg-accent/12 font-semibold text-accent" : "border-line hover:bg-bg-3")}>
              {String(l)}
            </button>
          ))}
        </div>
      );
      break;
    case "date":
      control = <input id={id} type="date" className={inputCls} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value || null)} />;
      break;
    case "composition":
      control = <CompositionInput value={(value as Record<string, Bound>) ?? {}} onChange={onChange} normative={normative} gradeName={gradeName} />;
      break;
    default:
      control = <input id={id} className={inputCls} value={(value as string) ?? ""} maxLength={def.validation?.maxLength ?? 300} onChange={(e) => onChange(e.target.value)} />;
  }

  return (
    <div className={clsx("flex flex-col gap-1.5", wide && "sm:col-span-2")}>
      <div className="flex flex-wrap items-center gap-2">
        <label id={`${id}-label`} htmlFor={id} className="text-sm font-semibold">
          {def.label_fr}
          {required ? <span className="text-accent"> *</span> : null}
        </label>
        <span className="text-[11px] text-text-3">{required ? "Obligatoire" : LEVEL_LABELS[def.level]}</span>
        <AskChuti question={`À quoi sert le champ « ${def.label_fr} » de la fiche matière et comment le remplir ?`} topic={`Champ : ${def.label_fr}`} step={`champ-${def.key}`} label="Aide de Chuti" compact />
        {def.sensitive && isFilled(value) && (
          <span className="ml-auto flex items-center gap-1">
            {provenance && <ProvenanceBadge p={provenance} compact />}
            <select
              aria-label={`Source de la valeur — ${def.label_fr}`}
              value={provenance === "ia" ? "ia" : provenance ?? "declare"}
              onChange={(e) => onProvenance(e.target.value as Provenance)}
              className="min-h-8 rounded-md border border-line bg-bg-1 px-1.5 text-xs"
            >
              {provenance === "ia" && <option value="ia">{PROVENANCES.ia.label}</option>}
              {SELECTABLE_PROVENANCES.map((x) => <option key={x} value={x}>{PROVENANCES[x].label}</option>)}
            </select>
          </span>
        )}
      </div>
      {control}
      {def.help_fr && <p className="text-xs text-text-3">{def.help_fr}</p>}
      {provenance === "certificat" && <p className="text-xs text-text-3">« Certificat joint » n&apos;est retenu qu&apos;avec un certificat ajouté et confirmé dans les documents du lot.</p>}
      {error && <p role="alert" className="text-xs font-semibold text-danger">{error}</p>}
    </div>
  );
}

const ELEMENTS = ["C", "Mn", "Si", "P", "S", "Cr", "Ni", "Mo", "Cu", "N", "Mg", "Zn", "Fe", "Ti", "Al", "Sn", "Pb"];

function CompositionInput({ value, onChange, normative, gradeName }: { value: Record<string, Bound>; onChange: (v: unknown, p?: Provenance) => void; normative: Record<string, Bound> | null; gradeName?: string }) {
  const [adding, setAdding] = useState("");
  const rows = Object.entries(value);
  const setEl = (el: string, b: Bound | null) => {
    const next = { ...value };
    if (b) next[el] = b;
    else delete next[el];
    onChange(Object.keys(next).length ? next : null);
  };
  const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));
  return (
    <div className="flex flex-col gap-2">
      {normative && (
        <button type="button" onClick={() => onChange(normative, "normatif")} className="inline-flex min-h-10 items-center gap-2 self-start rounded-[10px] border border-line px-3 text-sm hover:bg-bg-3">
          <BookOpen aria-hidden className="h-4 w-4" /> Utiliser la composition normative de {gradeName}
          <span className="text-xs text-text-3">(valeur normative, non mesurée sur ce lot)</span>
        </button>
      )}
      {rows.length > 0 && (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-text-3">
              <th className="py-1 font-medium">Élément</th>
              <th className="py-1 font-medium">min (%)</th>
              <th className="py-1 font-medium">max (%)</th>
              <th><span className="sr-only">Retirer</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([el, b]) => (
              <tr key={el}>
                <td className="py-1 pr-2 font-semibold">{el}</td>
                <td className="py-1 pr-2"><input aria-label={`${el} minimum`} inputMode="decimal" className={inputCls} value={b?.min ?? ""} onChange={(e) => setEl(el, { ...b, min: num(e.target.value) })} /></td>
                <td className="py-1 pr-2"><input aria-label={`${el} maximum`} inputMode="decimal" className={inputCls} value={b?.max ?? ""} onChange={(e) => setEl(el, { ...b, max: num(e.target.value) })} /></td>
                <td><button type="button" aria-label={`Retirer ${el}`} onClick={() => setEl(el, null)} className="grid h-10 w-10 place-items-center rounded-lg hover:bg-bg-3"><Trash2 aria-hidden className="h-4 w-4" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="flex gap-2">
        <select aria-label="Élément à ajouter" value={adding} onChange={(e) => setAdding(e.target.value)} className="min-h-10 rounded-[10px] border border-line bg-bg-1 px-2 text-sm">
          <option value="">Élément…</option>
          {ELEMENTS.filter((e) => !(e in value)).map((e) => <option key={e} value={e}>{e}</option>)}
        </select>
        <button type="button" disabled={!adding} onClick={() => { setEl(adding, { min: null, max: null }); setAdding(""); }} className="inline-flex min-h-10 items-center gap-1 rounded-[10px] border border-line px-3 text-sm disabled:opacity-50">
          <Plus aria-hidden className="h-4 w-4" /> Ajouter
        </button>
      </div>
      <p className="text-xs text-text-3">Une valeur inconnue reste vide : rien n&apos;est jamais inventé.</p>
    </div>
  );
}
