"use client";
import { useMemo, useState } from "react";
import { Button, Field, Input, Select } from "@/components/ui";
import { MATERIALS } from "@/lib/format";
import { defsFor, type Bound, type FieldDef, type RefGrade, type RequirementCriteria } from "@/lib/specs";

export interface RequirementInitial {
  id?: string;
  name: string;
  material: string;
  criteria: RequirementCriteria;
  quantity_kg: string | null;
  frequency: string | null;
}

type Mode = "" | "require" | "exclude";

/**
 * Formulaire de cahier des charges : les critères proposés dépendent de la matière (définitions de la famille).
 * Les critères sont sérialisés dans un champ caché `criteria` (JSON), revalidé côté serveur (Zod + clés connues).
 */
export function RequirementForm({ defs, grades, initial, action }: { defs: FieldDef[]; grades: RefGrade[]; initial?: RequirementInitial; action: (fd: FormData) => void }) {
  const [material, setMaterial] = useState(initial?.material ?? "acier");
  const c0 = initial?.criteria ?? {};
  const [gradesTxt, setGradesTxt] = useState((c0.grades ?? []).join(", "));
  const [ranges, setRanges] = useState<Record<string, Bound>>(c0.ranges ?? {});
  const [lists, setLists] = useState<Record<string, { mode: Mode; values: string[] }>>(() => {
    const o: Record<string, { mode: Mode; values: string[] }> = {};
    for (const [k, v] of Object.entries(c0.require ?? {})) o[k] = { mode: "require", values: v };
    for (const [k, v] of Object.entries(c0.exclude ?? {})) o[k] = { mode: "exclude", values: v };
    return o;
  });
  const [cert, setCert] = useState(!!c0.certificate_required);
  const [minScore, setMinScore] = useState(c0.min_completeness != null ? String(c0.min_completeness) : "");
  const [minQty, setMinQty] = useState(c0.min_quantity_kg != null ? String(c0.min_quantity_kg) : "");

  const fam = useMemo(() => defsFor(defs, material), [defs, material]);
  const numeric = fam.filter((d) => ["number", "range", "percent"].includes(d.type) && d.section !== "tracabilite");
  const choice = fam.filter((d) => ["enum", "multi"].includes(d.type) && d.options.length > 0);
  const famGrades = grades.filter((g) => g.family === material);

  const criteria = useMemo(() => {
    const keys = new Set(fam.map((d) => d.key));
    const out: RequirementCriteria = {};
    const g = gradesTxt.split(/[,;]/).map((x) => x.trim()).filter(Boolean);
    if (g.length) out.grades = g;
    const r = Object.fromEntries(Object.entries(ranges).filter(([k, b]) => keys.has(k) && (b.min != null || b.max != null)));
    if (Object.keys(r).length) out.ranges = r;
    const req = Object.fromEntries(Object.entries(lists).filter(([k, v]) => keys.has(k) && v.mode === "require" && v.values.length).map(([k, v]) => [k, v.values]));
    const exc = Object.fromEntries(Object.entries(lists).filter(([k, v]) => keys.has(k) && v.mode === "exclude" && v.values.length).map(([k, v]) => [k, v.values]));
    if (Object.keys(req).length) out.require = req;
    if (Object.keys(exc).length) out.exclude = exc;
    if (cert) out.certificate_required = true;
    if (minScore !== "") out.min_completeness = Math.max(0, Math.min(100, Math.round(Number(minScore))));
    if (minQty !== "" && Number(minQty) > 0) out.min_quantity_kg = Number(minQty);
    return out;
  }, [fam, gradesTxt, ranges, lists, cert, minScore, minQty]);

  const setBound = (k: string, side: "min" | "max", v: string) =>
    setRanges((r) => ({ ...r, [k]: { ...r[k], [side]: v === "" ? null : Number(v.replace(",", ".")) } }));
  const toggleValue = (k: string, val: string) =>
    setLists((l) => {
      const cur = l[k] ?? { mode: "require" as Mode, values: [] };
      const values = cur.values.includes(val) ? cur.values.filter((x) => x !== val) : [...cur.values, val];
      return { ...l, [k]: { mode: cur.mode || "require", values } };
    });

  return (
    <form action={action} className="flex flex-col gap-4">
      {initial?.id && <input type="hidden" name="id" value={initial.id} />}
      <input type="hidden" name="criteria" value={JSON.stringify(criteria)} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nom" htmlFor="rq-name"><Input id="rq-name" name="name" required minLength={2} maxLength={80} defaultValue={initial?.name} placeholder="Ex. Chutes S235 pour découpe laser" /></Field>
        <Field label="Matière" htmlFor="rq-mat">
          <Select id="rq-mat" name="material" value={material} onChange={(e) => setMaterial(e.target.value)}>
            {MATERIALS.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}
          </Select>
        </Field>
        <Field label="Quantité visée (kg)" htmlFor="rq-q" hint="Facultatif"><Input id="rq-q" name="quantity_kg" type="number" min={1} defaultValue={initial?.quantity_kg ?? ""} /></Field>
        <Field label="Fréquence du besoin" htmlFor="rq-f">
          <Select id="rq-f" name="frequency" defaultValue={initial?.frequency ?? ""}>
            <option value="">Non précisée</option>
            <option value="ponctuel">Ponctuel</option>
            <option value="hebdomadaire">Hebdomadaire</option>
            <option value="mensuel">Mensuel</option>
            <option value="trimestriel">Trimestriel</option>
          </Select>
        </Field>
      </div>

      <fieldset className="flex flex-col gap-3 rounded-lg border border-line p-3">
        <legend className="px-1 text-sm font-semibold">Critères techniques</legend>
        <Field label="Nuances / alliages acceptés" htmlFor="rq-g" hint="Séparés par des virgules. Vide = toutes.">
          <Input id="rq-g" list="rq-grades" value={gradesTxt} onChange={(e) => setGradesTxt(e.target.value)} placeholder={famGrades.slice(0, 3).map((g) => g.designation).join(", ")} />
          <datalist id="rq-grades">{famGrades.map((g) => <option key={g.designation} value={g.designation} />)}</datalist>
        </Field>
        {numeric.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2">
            {numeric.map((d) => (
              <div key={d.key} className="flex flex-col gap-1">
                <span className="text-sm text-text-2">{d.label_fr}{d.unit ? ` (${d.unit})` : ""}</span>
                <div className="flex gap-2">
                  <Input aria-label={`${d.label_fr} minimum`} type="number" step="any" placeholder="min" value={ranges[d.key]?.min ?? ""} onChange={(e) => setBound(d.key, "min", e.target.value)} />
                  <Input aria-label={`${d.label_fr} maximum`} type="number" step="any" placeholder="max" value={ranges[d.key]?.max ?? ""} onChange={(e) => setBound(d.key, "max", e.target.value)} />
                </div>
              </div>
            ))}
          </div>
        )}
        {choice.map((d) => {
          const cur = lists[d.key] ?? { mode: "" as Mode, values: [] };
          return (
            <div key={d.key} className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-text-2">{d.label_fr}</span>
                <Select aria-label={`${d.label_fr} : type de critère`} className="w-auto" value={cur.mode} onChange={(e) => setLists((l) => ({ ...l, [d.key]: { ...cur, mode: e.target.value as Mode } }))}>
                  <option value="">Indifférent</option>
                  <option value="require">Doit être</option>
                  <option value="exclude">Ne doit pas être</option>
                </Select>
              </div>
              {cur.mode && (
                <div className="flex flex-wrap gap-2">
                  {d.options.map((o) => (
                    <label key={o.value} className="flex items-center gap-1 text-sm">
                      <input type="checkbox" checked={cur.values.includes(o.value)} onChange={() => toggleValue(d.key, o.value)} /> {o.label}
                    </label>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Complétude minimale de la fiche (%)" htmlFor="rq-s"><Input id="rq-s" type="number" min={0} max={100} value={minScore} onChange={(e) => setMinScore(e.target.value)} /></Field>
          <Field label="Quantité minimale par lot (kg)" htmlFor="rq-mq"><Input id="rq-mq" type="number" min={1} value={minQty} onChange={(e) => setMinQty(e.target.value)} /></Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={cert} onChange={(e) => setCert(e.target.checked)} /> Certificat matière obligatoire</label>
      </fieldset>
      <Button type="submit" variant="green">{initial?.id ? "Enregistrer les modifications" : "Créer le cahier des charges"}</Button>
    </form>
  );
}
