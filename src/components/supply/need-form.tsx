import { Button, Field, Input, Select } from "@/components/ui";
import { MATERIALS } from "@/lib/format";
import type { NeedRow } from "@/server/supply";

const ALERTS: [string, string][] = [
  ["missing", "Dépôt attendu non arrivé"],
  ["regularity", "Régularité d'une source en baisse"],
  ["new_source", "Nouvelle source compatible"],
  ["coverage", "Couverture sous le seuil"],
  ["dominant", "Dépendance à une seule source"],
];

/** Formulaire de besoin d'approvisionnement (rendu serveur, sans JavaScript). */
export function NeedForm({ need, requirements, action }: { need?: NeedRow; requirements: { id: string; name: string; material: string }[]; action: (fd: FormData) => Promise<void> }) {
  const share = need?.capturable_share != null ? Math.round(Number(need.capturable_share) * 100) : "";
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      {need && <input type="hidden" name="id" value={need.id} />}
      <div className="sm:col-span-2">
        <Field label="Nom du besoin" htmlFor="n-name">
          <Input id="n-name" name="name" required minLength={2} maxLength={80} defaultValue={need?.name} placeholder="Ex. Acier pour la production de châssis" />
        </Field>
      </div>
      <Field label="Matière" htmlFor="n-mat">
        <Select id="n-mat" name="material" defaultValue={need?.material ?? "acier"}>
          {MATERIALS.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}
        </Select>
      </Field>
      <Field label="Cahier des charges (facultatif)" htmlFor="n-req" hint="Filtre les sources compatibles avec vos critères techniques.">
        <Select id="n-req" name="requirement_id" defaultValue={need?.requirement_id ?? ""}>
          <option value="">Aucun</option>
          {requirements.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </Select>
      </Field>
      <Field label="Quantité consommée (kg)" htmlFor="n-qty">
        <Input id="n-qty" name="qty_kg_per_period" type="number" min={1} step="any" required defaultValue={need ? Number(need.qty_kg_per_period) : 2000} />
      </Field>
      <Field label="Par période de (semaines)" htmlFor="n-per">
        <Input id="n-per" name="period_weeks" type="number" min={1} max={52} required defaultValue={need?.period_weeks ?? 4} />
      </Field>
      <Field label="Délai de réaction (jours)" htmlFor="n-react" hint="Temps qu'il vous faut pour commander de la matière neuve.">
        <Input id="n-react" name="reaction_days" type="number" min={0} max={120} required defaultValue={need?.reaction_days ?? 7} />
      </Field>
      <Field label="Tolérance (%)" htmlFor="n-tol" hint="Manque acceptable avant de parler de rupture.">
        <Input id="n-tol" name="tolerance_pct" type="number" min={0} max={100} required defaultValue={need?.tolerance_pct ?? 10} />
      </Field>
      <Field label="Rayon de recherche (km)" htmlFor="n-rad">
        <Input id="n-rad" name="radius_km" type="number" min={5} max={500} required defaultValue={need?.radius_km ?? 50} />
      </Field>
      <Field label="Part captable (%) — facultatif" htmlFor="n-share" hint="Part de la production d'une source que vous obtenez réellement. Vide : estimée d'après vos achats, sinon valeur prudente.">
        <Input id="n-share" name="capturable_share" type="number" min={5} max={100} defaultValue={share} />
      </Field>
      <fieldset className="sm:col-span-2">
        <legend className="mb-2 text-sm font-semibold">Alertes</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {ALERTS.map(([k, label]) => (
            <label key={k} className="inline-flex items-center gap-2 text-sm">
              <input type="checkbox" name={`alert_${k}`} defaultChecked={need ? need.alerts?.[k as keyof NeedRow["alerts"]] !== false : true} className="h-4 w-4" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="sm:col-span-2"><Button>{need ? "Enregistrer" : "Créer le besoin"}</Button></div>
    </form>
  );
}
