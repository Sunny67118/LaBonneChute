import { getDb } from "@/server/db";
import { Badge, Button, Card, Field, Flash, Input, PageHeader, Select, Table } from "@/components/ui";
import { dateFr } from "@/lib/format";
import { prospectAction } from "../../actions/admin";

const STATUS: Record<string, string> = { a_visiter: "À visiter", demo_faite: "Démo faite", inscrite: "Inscrite", active: "Active" };
const CHANNEL: Record<string, string> = { visite_usine: "Visite d'usine", cci_federation: "CCI / fédération", salon: "Salon", editeur_erp: "Éditeur ERP", bouche_a_oreille: "Bouche-à-oreille", autre: "Autre" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const db = await getDb();
  const rows = await db.query<{ id: string; company_name: string; contact_name: string | null; city: string | null; sector: string | null; channel: string; status: string; notes: string | null; updated_at: string }>("select * from prospects order by updated_at desc");
  const funnel = Object.keys(STATUS).map((k) => [STATUS[k], rows.filter((r) => r.status === k).length] as const);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="CRM prospects" subtitle="Usines contactées et canal d'acquisition." actions={<a className="rounded-lg border border-border px-3 py-2 text-sm font-semibold" href="/api/admin/export?table=prospects">⬇ CSV</a>} />
      <Flash sp={sp} />
      <div className="flex flex-wrap gap-2">{funnel.map(([l, n]) => <Badge key={l} tone="steel">{l} : {n}</Badge>)}</div>
      <Card>
        <form action={prospectAction} className="grid gap-3 sm:grid-cols-4 sm:items-end">
          <Field label="Entreprise" htmlFor="c"><Input id="c" name="company_name" required /></Field>
          <Field label="Contact" htmlFor="ct"><Input id="ct" name="contact_name" /></Field>
          <Field label="Ville" htmlFor="v"><Input id="v" name="city" /></Field>
          <Field label="Secteur" htmlFor="s"><Input id="s" name="sector" /></Field>
          <Field label="Canal" htmlFor="ch"><Select id="ch" name="channel">{Object.entries(CHANNEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          <Field label="Statut" htmlFor="st"><Select id="st" name="status">{Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          <Field label="Notes" htmlFor="n"><Input id="n" name="notes" /></Field>
          <Button variant="green">Ajouter</Button>
        </form>
      </Card>
      <Table
        head={["Entreprise", "Ville / secteur", "Canal", "Statut", "Notes", "MAJ"]}
        rows={rows.map((r) => [
          <span key="c" className="font-semibold">{r.company_name}<br /><span className="text-xs text-muted">{r.contact_name}</span></span>,
          `${r.city ?? ""} — ${r.sector ?? ""}`,
          CHANNEL[r.channel],
          <form key="f" action={prospectAction} className="flex gap-1"><input type="hidden" name="id" value={r.id} /><Select name="status" defaultValue={r.status} aria-label="Statut" className="min-h-9 py-1 text-sm">{Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select><Button variant="secondary" className="min-h-9 px-2 py-1 text-xs">OK</Button></form>,
          r.notes,
          dateFr(r.updated_at),
        ])}
      />
    </div>
  );
}
