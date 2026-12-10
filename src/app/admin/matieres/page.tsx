import Link from "next/link";
import clsx from "clsx";
import { getDb } from "@/server/db";
import { Badge, Button, Card, Flash, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { dateFr } from "@/lib/format";
import { LEVEL_LABELS, SECTIONS } from "@/lib/specs";
import { specRefDeleteAction, specRefImportAction, specRefSaveAction } from "@/app/actions/spec-admin";

export const metadata = { title: "Référentiels matières" };

const TABS = [
  ["spec_field_definitions", "Champs de fiche"],
  ["reference_grades", "Nuances de référence"],
  ["plausibility_ranges", "Plages plausibles"],
  ["hazard_questions", "Questions de dangerosité"],
  ["journal", "Journal"],
] as const;
const FAMILIES = ["commun", "acier", "inox", "aluminium", "cuivre_laiton", "bois", "plastique", "surstock", "autre"];
const TYPES = ["text", "number", "range", "enum", "autocomplete", "boolean", "date", "percent", "multi", "composition"];
const small = "min-h-9 px-2 py-1 text-sm";
const json = (v: unknown) => (v && typeof v === "object" && Object.keys(v).length ? JSON.stringify(v) : "");

type Row = Record<string, unknown> & { id: string };

function StatusBadge({ s }: { s: unknown }) {
  return <Badge tone={s === "valide" ? "green" : "orange"}>{s === "valide" ? "validé" : "À VALIDER"}</Badge>;
}

function Hidden({ table, famille }: { table: string; famille?: string }) {
  return (
    <>
      <input type="hidden" name="table" value={table} />
      {famille && <input type="hidden" name="famille" value={famille} />}
    </>
  );
}

function L({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return <label className={clsx("flex flex-col text-xs text-text-2", className)}>{label}{children}</label>;
}

/** Page admin « Référentiels matières » (K10) : édition, import/export CSV, journal des modifications. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const tab = TABS.some(([k]) => k === sp.onglet) ? sp.onglet! : "spec_field_definitions";
  const famille = FAMILIES.includes(sp.famille ?? "") ? sp.famille! : "acier";
  const db = await getDb();
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Référentiels matières"
        subtitle="Champs des fiches techniques, nuances normatives, plages plausibles et garde-fou de dangerosité. Toute valeur est « À VALIDER » tant qu'une personne ne l'a pas vérifiée sur une source citée. Chaque modification est journalisée."
      />
      <Flash sp={sp} />
      <nav aria-label="Référentiels" className="flex flex-wrap gap-1">
        {TABS.map(([k, label]) => (
          <Link key={k} href={`/admin/matieres?onglet=${k}`} aria-current={tab === k ? "page" : undefined} className={clsx("rounded-lg px-3 py-2 text-sm font-medium", tab === k ? "bg-bg-3" : "text-text-2 hover:bg-bg-3/60")}>
            {label}
          </Link>
        ))}
      </nav>
      {tab !== "journal" && (
        <Card className="flex flex-wrap items-end gap-3 p-3">
          <a className="text-sm font-semibold text-accent underline" href={`/api/admin/export?table=${tab}`}>Exporter en CSV</a>
          <form action={specRefImportAction} className="flex flex-wrap items-end gap-2">
            <Hidden table={tab} famille={famille} />
            <L label="Importer un CSV (mêmes colonnes que l'export ; tout ou rien)"><input type="file" name="file" accept=".csv,text/csv" required className="text-sm" /></L>
            <Button variant="secondary" className={small}>Importer</Button>
          </form>
        </Card>
      )}
      {tab === "spec_field_definitions" && <Fields famille={famille} rows={await db.query<Row>("select * from spec_field_definitions where family = $1 order by section, ord", [famille])} />}
      {tab === "reference_grades" && <Grades rows={await db.query<Row>("select * from reference_grades order by family, designation")} />}
      {tab === "plausibility_ranges" && <Ranges rows={await db.query<Row>("select * from plausibility_ranges order by family, key")} />}
      {tab === "hazard_questions" && <Hazards rows={await db.query<Row>("select * from hazard_questions order by ord")} />}
      {tab === "journal" && (
        <Journal
          rows={await db.query<{ id: string; action: string; target_type: string; target_id: string; details: { before?: unknown; after?: unknown }; created_at: string; email: string | null }>(
            "select a.id, a.action, a.target_type, a.target_id, a.details, a.created_at, u.email from audit_log a left join users u on u.id = a.actor_user_id where a.action like 'specref.%' order by a.created_at desc limit 100",
          )}
        />
      )}
    </div>
  );
}

function Fields({ famille, rows }: { famille: string; rows: Row[] }) {
  const form = (r?: Row) => (
    <form key={r?.id ?? "new"} action={specRefSaveAction} className={clsx("grid grid-cols-2 items-end gap-2 rounded-lg border p-2 md:grid-cols-6", r ? "border-line" : "border-dashed border-line")}>
      <Hidden table="spec_field_definitions" famille={famille} />
      <input type="hidden" name="family" value={famille} />
      {r ? <input type="hidden" name="key" value={String(r.key)} /> : <L label="Clé"><Input className={small} name="key" required pattern="[a-z0-9_]{1,40}" /></L>}
      <L label={r ? `Libellé (${String(r.key)})` : "Libellé"} className="md:col-span-2"><Input className={small} name="label_fr" defaultValue={String(r?.label_fr ?? "")} required /></L>
      <L label="Type"><Select className={small} name="type" defaultValue={String(r?.type ?? "text")}>{TYPES.map((t) => <option key={t}>{t}</option>)}</Select></L>
      <L label="Niveau"><Select className={small} name="level" defaultValue={String(r?.level ?? "optional")}>{Object.entries(LEVEL_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></L>
      <L label="Section"><Select className={small} name="section" defaultValue={String(r?.section ?? "identification")}>{SECTIONS.map((s) => <option key={s.code} value={s.code}>{s.label}</option>)}</Select></L>
      <L label="Unité"><Input className={small} name="unit" defaultValue={String(r?.unit ?? "")} /></L>
      <L label="Unités de saisie"><Input className={small} name="input_units" defaultValue={((r?.input_units as string[]) ?? []).join(",")} /></L>
      <L label="Ordre"><Input className={small} name="ord" type="number" defaultValue={String(r?.ord ?? 0)} /></L>
      <L label="Statut"><Select className={small} name="status" defaultValue={String(r?.status ?? "a_valider")}><option value="a_valider">À valider</option><option value="valide">Validé</option></Select></L>
      <L label="Aide" className="col-span-2"><Input className={small} name="help_fr" defaultValue={String(r?.help_fr ?? "")} /></L>
      <L label="Options (JSON [{value,label}])" className="col-span-2"><Textarea className="min-h-9 text-xs" name="options" defaultValue={json(r?.options)} rows={1} /></L>
      <L label="Validation (JSON)" className="col-span-2"><Input className={small} name="validation" defaultValue={json(r?.validation)} /></L>
      <div className="col-span-2 flex flex-wrap gap-3 text-xs md:col-span-3">
        {(["show_in_card", "filterable", "sensitive", "active"] as const).map((b) => (
          <label key={b} className="flex items-center gap-1">
            <input type="hidden" name={`has_${b}`} value="1" />
            <input type="checkbox" name={b} defaultChecked={r ? Boolean(r[b]) : b === "active"} />
            {{ show_in_card: "sur la carte", filterable: "filtrable", sensitive: "provenance", active: "actif" }[b]}
          </label>
        ))}
        {r && <StatusBadge s={r.status} />}
      </div>
      <Button variant="secondary" className={small}>{r ? "Enregistrer" : "Ajouter le champ"}</Button>
    </form>
  );
  return (
    <div className="flex flex-col gap-2">
      <nav aria-label="Familles" className="flex flex-wrap gap-1">
        {FAMILIES.map((f) => (
          <Link key={f} href={`/admin/matieres?onglet=spec_field_definitions&famille=${f}`} aria-current={f === famille ? "page" : undefined} className={clsx("rounded-full px-3 py-1 text-xs", f === famille ? "bg-accent text-white" : "bg-bg-3")}>{f}</Link>
        ))}
      </nav>
      <p className="text-sm text-text-2">Un champ n&apos;est jamais supprimé (des fiches y font référence) : décochez « actif » pour le retirer du formulaire.</p>
      {rows.map((r) => form(r))}
      {form()}
    </div>
  );
}

function DeleteBtn({ table, id }: { table: string; id: string }) {
  return (
    <form action={specRefDeleteAction}>
      <Hidden table={table} />
      <input type="hidden" name="id" value={id} />
      <Button variant="ghost" className={small} aria-label="Supprimer la ligne">Supprimer</Button>
    </form>
  );
}

function Grades({ rows }: { rows: Row[] }) {
  const form = (r?: Row) => (
    <div key={r?.id ?? "new"} className={clsx("flex items-end gap-2 rounded-lg border p-2", r ? "border-line" : "border-dashed border-line")}>
      <form action={specRefSaveAction} className="grid flex-1 grid-cols-2 items-end gap-2 md:grid-cols-6">
        <Hidden table="reference_grades" />
        <L label="Famille"><Select className={small} name="family" defaultValue={String(r?.family ?? "acier")}>{FAMILIES.map((f) => <option key={f}>{f}</option>)}</Select></L>
        <L label="Désignation"><Input className={small} name="designation" defaultValue={String(r?.designation ?? "")} required readOnly={!!r} /></L>
        <L label="Alias"><Input className={small} name="aliases" defaultValue={((r?.aliases as string[]) ?? []).join(",")} /></L>
        <L label="Norme"><Input className={small} name="standard" defaultValue={String(r?.standard ?? "")} /></L>
        <L label="N° matière"><Input className={small} name="number" defaultValue={String(r?.number ?? "")} /></L>
        <L label="Statut"><Select className={small} name="status" defaultValue={String(r?.status ?? "a_valider")}><option value="a_valider">À valider</option><option value="valide">Validé</option></Select></L>
        <L label="Composition (JSON, % massique)" className="col-span-2"><Input className={small} name="composition" defaultValue={json(r?.composition)} placeholder='{"C":{"max":0.17}}' /></L>
        <L label="Propriétés (JSON)" className="col-span-2"><Input className={small} name="properties" defaultValue={json(r?.properties)} placeholder='{"limite_elastique":{"min":235}}' /></L>
        <L label={`Source${r?.source_date ? ` (${dateFr(String(r.source_date))})` : ""}`} className="col-span-2"><Input className={small} name="source" defaultValue={String(r?.source ?? "")} /></L>
        <L label="Date de la source"><Input className={small} name="source_date" type="date" defaultValue={r?.source_date instanceof Date ? `${r.source_date.getFullYear()}-${String(r.source_date.getMonth() + 1).padStart(2, "0")}-${String(r.source_date.getDate()).padStart(2, "0")}` : String(r?.source_date ?? "").slice(0, 10)} /></L>
        <L label="Note" className="col-span-2 md:col-span-4"><Input className={small} name="note" defaultValue={String(r?.note ?? "")} /></L>
        <Button variant="secondary" className={small}>{r ? "Enregistrer" : "Ajouter la nuance"}</Button>
      </form>
      {r && <DeleteBtn table="reference_grades" id={r.id} />}
    </div>
  );
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-text-2">Ne saisissez une composition ou une propriété qu&apos;avec une source vérifiable (norme, fiche producteur) ; sinon laissez vide.</p>
      {rows.map((r) => form(r))}
      {form()}
    </div>
  );
}

function Ranges({ rows }: { rows: Row[] }) {
  const form = (r?: Row) => (
    <div key={r?.id ?? "new"} className={clsx("flex items-end gap-2 rounded-lg border p-2", r ? "border-line" : "border-dashed border-line")}>
      <form action={specRefSaveAction} className="grid flex-1 grid-cols-2 items-end gap-2 md:grid-cols-8">
        <Hidden table="plausibility_ranges" />
        <L label="Famille"><Select className={small} name="family" defaultValue={String(r?.family ?? "acier")}>{FAMILIES.map((f) => <option key={f}>{f}</option>)}</Select></L>
        <L label="Champ"><Input className={small} name="key" defaultValue={String(r?.key ?? "")} required readOnly={!!r} /></L>
        <L label="Min"><Input className={small} name="min" defaultValue={r?.min == null ? "" : String(r.min)} /></L>
        <L label="Max"><Input className={small} name="max" defaultValue={r?.max == null ? "" : String(r.max)} /></L>
        <L label="Unité"><Input className={small} name="unit" defaultValue={String(r?.unit ?? "")} /></L>
        <L label="Statut"><Select className={small} name="status" defaultValue={String(r?.status ?? "a_valider")}><option value="a_valider">À valider</option><option value="valide">Validé</option></Select></L>
        <L label="Message" className="col-span-2"><Input className={small} name="message" defaultValue={String(r?.message ?? "")} /></L>
        <L label="Source" className="col-span-2 md:col-span-6"><Input className={small} name="source" defaultValue={String(r?.source ?? "")} /></L>
        <Button variant="secondary" className={small}>{r ? "Enregistrer" : "Ajouter"}</Button>
      </form>
      {r && <DeleteBtn table="plausibility_ranges" id={r.id} />}
    </div>
  );
  return <div className="flex flex-col gap-2">{rows.map((r) => form(r))}{form()}</div>;
}

function Hazards({ rows }: { rows: Row[] }) {
  const form = (r?: Row) => (
    <div key={r?.id ?? "new"} className={clsx("flex items-end gap-2 rounded-lg border p-2", r ? "border-line" : "border-dashed border-line")}>
      <form action={specRefSaveAction} className="grid flex-1 grid-cols-2 items-end gap-2 md:grid-cols-6">
        <Hidden table="hazard_questions" />
        <L label="Code"><Input className={small} name="code" defaultValue={String(r?.code ?? "")} required readOnly={!!r} /></L>
        <L label="Famille (vide = toutes)"><Select className={small} name="family" defaultValue={String(r?.family ?? "")}><option value="">toutes</option>{FAMILIES.map((f) => <option key={f}>{f}</option>)}</Select></L>
        <L label="Question" className="col-span-2"><Input className={small} name="question" defaultValue={String(r?.question ?? "")} required /></L>
        <L label="Ordre"><Input className={small} name="ord" type="number" defaultValue={String(r?.ord ?? 0)} /></L>
        <label className="flex items-center gap-1 text-xs"><input type="hidden" name="has_active" value="1" /><input type="checkbox" name="active" defaultChecked={r ? Boolean(r.active) : true} /> active</label>
        <Button variant="secondary" className={small}>{r ? "Enregistrer" : "Ajouter"}</Button>
      </form>
      {r && <DeleteBtn table="hazard_questions" id={r.id} />}
    </div>
  );
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-text-2">Une réponse « oui » bloque toujours la publication. Désactiver une question affaiblit le garde-fou : à faire uniquement après avis juridique.</p>
      {rows.map((r) => form(r))}
      {form()}
    </div>
  );
}

function Journal({ rows }: { rows: { id: string; action: string; target_type: string; target_id: string; details: { before?: unknown; after?: unknown }; created_at: string; email: string | null }[] }) {
  if (!rows.length) return <p className="text-sm text-text-2">Aucune modification des référentiels pour l&apos;instant.</p>;
  return (
    <div className="flex flex-col gap-2">
      {rows.map((r) => (
        <details key={r.id} className="rounded-lg border border-line p-2 text-sm">
          <summary className="cursor-pointer">
            {dateFr(r.created_at)} — <strong>{r.action.replace("specref.", "")}</strong> {r.target_type} <code>{r.target_id}</code> {r.email ? `par ${r.email}` : ""}
          </summary>
          <pre className="mt-2 overflow-x-auto text-xs">{JSON.stringify(r.details, null, 2)}</pre>
        </details>
      ))}
    </div>
  );
}
