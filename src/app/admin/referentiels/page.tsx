import { getDb } from "@/server/db";
import { DEFAULT_SETTINGS } from "@/server/settings";
import { Badge, Button, Card, Flash, Input, PageHeader, Select } from "@/components/ui";
import { MATERIALS, dateFr, materialLabel } from "@/lib/format";
import { emissionFactorAction, planAction, refPriceAction, settingAction } from "@/app/actions/admin";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const db = await getDb();
  const [prices, factors, plans, settings] = await Promise.all([
    db.query<{ id: string; material: string; form: string | null; new_price_min_eur_t: string | null; new_price_max_eur_t: string | null; recycler_price_min_eur_t: string | null; recycler_price_max_eur_t: string | null; warning: string | null; source: string | null; source_date: string | null; status: string }>("select * from reference_prices order by material, form nulls first"),
    db.query<{ id: string; material: string; factor_kgco2e_per_t: string | null; source: string | null; source_date: string | null; status: string }>("select * from emission_factors order by material"),
    db.query<{ code: string; label: string; monthly_price_cents: string; setup_fee_cents: string; seller_commission_rate: string; stripe_price_id: string | null }>("select * from plans order by monthly_price_cents"),
    db.query<{ key: string; value: unknown; description: string | null; updated_at: string }>("select * from settings order by key"),
  ]);
  const small = "min-h-9 px-2 py-1 text-sm";
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Référentiels, tarifs et paramètres" subtitle="Aucune valeur n'est codée en dur : tout se règle ici. Les valeurs de départ sont « À VALIDER »." />
      <Flash sp={sp} />
      <Card>
        <h2 className="mb-3 font-bold">Prix de référence (€/t)</h2>
        <div className="flex flex-col gap-2">
          {prices.map((p) => (
            <form key={p.id} action={refPriceAction} className="grid grid-cols-2 items-end gap-2 rounded-lg border border-border p-2 md:grid-cols-[110px_repeat(4,80px)_1fr_1fr_110px_auto]">
              <input type="hidden" name="id" value={p.id} />
              <div className="text-sm font-semibold">{materialLabel(p.material)}{p.form && ` / ${p.form}`}<br /><Badge tone={p.status === "valide" ? "green" : "orange"}>{p.status === "valide" ? "validé" : "À VALIDER"}</Badge></div>
              <label className="text-xs">Neuf min<Input className={small} name="new_min" defaultValue={p.new_price_min_eur_t ?? ""} /></label>
              <label className="text-xs">Neuf max<Input className={small} name="new_max" defaultValue={p.new_price_max_eur_t ?? ""} /></label>
              <label className="text-xs">Recycleur min<Input className={small} name="rec_min" defaultValue={p.recycler_price_min_eur_t ?? ""} /></label>
              <label className="text-xs">Recycleur max<Input className={small} name="rec_max" defaultValue={p.recycler_price_max_eur_t ?? ""} /></label>
              <label className="text-xs">Avertissement<Input className={small} name="warning" defaultValue={p.warning ?? ""} /></label>
              <label className="text-xs">Source ({dateFr(p.source_date)})<Input className={small} name="source" defaultValue={p.source ?? ""} /></label>
              <label className="text-xs">Statut<Select className={small} name="status" defaultValue={p.status}><option value="a_valider">À valider</option><option value="valide">Validé</option></Select></label>
              <Button variant="secondary" className={small}>OK</Button>
            </form>
          ))}
          <form action={refPriceAction} className="flex flex-wrap items-end gap-2 rounded-lg border border-dashed border-border p-2">
            <label className="text-xs">Matière<Select className={small} name="material">{MATERIALS.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}</Select></label>
            <label className="text-xs">Forme<Input className={small} name="form" /></label>
            <label className="text-xs">Neuf min<Input className={small} name="new_min" /></label>
            <label className="text-xs">Neuf max<Input className={small} name="new_max" /></label>
            <label className="text-xs">Rec. min<Input className={small} name="rec_min" /></label>
            <label className="text-xs">Rec. max<Input className={small} name="rec_max" /></label>
            <label className="text-xs">Source<Input className={small} name="source" /></label>
            <Button variant="secondary" className={small}>Ajouter une ligne</Button>
          </form>
          <p className="text-xs text-muted">Prix recycleur négatif = l&apos;usine paie pour évacuer (bois, plastique).</p>
        </div>
      </Card>
      <Card>
        <h2 className="mb-1 font-bold">Facteurs d&apos;émission (kg CO2e / t de matière neuve)</h2>
        <p className="mb-3 text-sm text-muted">Source attendue : Base Empreinte ADEME. Ne jamais inventer : laissé vide → « CO2 non calculé ».</p>
        <div className="flex flex-col gap-2">
          {factors.map((f) => (
            <form key={f.id} action={emissionFactorAction} className="grid grid-cols-2 items-end gap-2 md:grid-cols-[120px_120px_1fr_140px_110px_auto]">
              <input type="hidden" name="id" value={f.id} />
              <span className="text-sm font-semibold">{materialLabel(f.material)}</span>
              <label className="text-xs">Facteur<Input className={small} name="factor" defaultValue={f.factor_kgco2e_per_t ?? ""} placeholder="non renseigné" /></label>
              <label className="text-xs">Source<Input className={small} name="source" defaultValue={f.source ?? ""} /></label>
              <label className="text-xs">Date<Input className={small} name="date" type="date" defaultValue={f.source_date?.slice(0, 10) ?? ""} /></label>
              <label className="text-xs">Statut<Select className={small} name="status" defaultValue={f.status}><option value="a_valider">À valider</option><option value="valide">Validé</option></Select></label>
              <Button variant="secondary" className={small}>OK</Button>
            </form>
          ))}
        </div>
      </Card>
      <Card>
        <h2 className="mb-3 font-bold">Grille tarifaire (à valider auprès des usines)</h2>
        {plans.map((p) => (
          <form key={p.code} action={planAction} className="mb-2 grid grid-cols-2 items-end gap-2 md:grid-cols-[110px_110px_110px_110px_1fr_auto]">
            <input type="hidden" name="code" value={p.code} />
            <span className="font-semibold">{p.label}</span>
            <label className="text-xs">€/mois<Input className={small} name="monthly_eur" defaultValue={Number(p.monthly_price_cents) / 100} /></label>
            <label className="text-xs">Installation €<Input className={small} name="setup_eur" defaultValue={Number(p.setup_fee_cents) / 100} /></label>
            <label className="text-xs">Commission %<Input className={small} name="commission_pct" defaultValue={Number(p.seller_commission_rate) * 100} /></label>
            <label className="text-xs">ID prix Stripe<Input className={small} name="stripe_price_id" defaultValue={p.stripe_price_id ?? ""} placeholder="price_…" /></label>
            <Button variant="secondary" className={small}>OK</Button>
          </form>
        ))}
      </Card>
      <Card>
        <h2 className="mb-3 font-bold">Paramètres (rayon, frais, seuils, délais…)</h2>
        <div className="flex flex-col gap-2">
          {settings.map((s) => (
            <form key={s.key} action={settingAction} className="grid items-end gap-2 md:grid-cols-[1fr_260px_auto]">
              <input type="hidden" name="key" value={s.key} />
              <div className="text-sm"><code>{s.key}</code><br /><span className="text-xs text-muted">{s.description ?? DEFAULT_SETTINGS[s.key as keyof typeof DEFAULT_SETTINGS]?.description}</span></div>
              <Input className={small} name="value" defaultValue={JSON.stringify(s.value)} aria-label={s.key} />
              <Button variant="secondary" className={small}>OK</Button>
            </form>
          ))}
        </div>
      </Card>
    </div>
  );
}
