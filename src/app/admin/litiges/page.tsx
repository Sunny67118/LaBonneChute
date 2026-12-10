import { getDb } from "@/server/db";
import { Image as ImageIcon } from "lucide-react";
import { signedUrl } from "@/server/storage";
import { Badge, Button, Card, EmptyState, Field, Flash, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { dateFr, eur } from "@/lib/format";
import { disputeArbitrageAction, resolveDisputeAction } from "@/app/actions/admin";
import { loadSpecRefs } from "@/server/specs";
import { defsFor, formatSpecValue, type Specs } from "@/lib/specs";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const db = await getDb();
  const disputes = await db.query<{ id: string; reason: string; status: string; photos: string[]; created_at: string; resolution_note: string | null; reference: string; title: string; buyer_total_cents: string; opener: string; seller: string; buyer: string; kind: string; nonconform_keys: string[]; spec_snapshot: { version: number; material: string; specs: Specs } | null }>(
    `select d.*, t.reference, t.spec_snapshot, l.title, t.buyer_total_cents, op.name opener, s.name seller, b.name buyer from disputes d join transactions t on t.id = d.transaction_id join lots l on l.id = t.lot_id
     join organizations op on op.id = d.opened_by_org_id join organizations s on s.id = t.seller_org_id join organizations b on b.id = t.buyer_org_id order by (d.status in ('ouvert','en_arbitrage')) desc, d.created_at desc`,
  );
  const refs = await loadSpecRefs();
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Litiges" subtitle="Signalement → message au vendeur → arbitrage → remboursement total/partiel ou libération." />
      <Flash sp={sp} />
      {disputes.length === 0 && <EmptyState title="Aucun litige" />}
      {disputes.map((d) => (
        <Card key={d.id}>
          <div className="flex flex-wrap items-center gap-2"><h2 className="font-bold">{d.title}</h2><Badge tone={d.status.startsWith("resolu") ? "green" : "red"}>{d.status.replace(/_/g, " ")}</Badge><span className="text-sm text-muted">{d.reference} — {dateFr(d.created_at, true)}</span></div>
          <p className="mt-1 text-sm">{d.seller} → {d.buyer} — total payé {eur(d.buyer_total_cents)}. Ouvert par <strong>{d.opener}</strong> :</p>
          <p className="mt-1 rounded-lg bg-background p-3 text-sm">{d.reason}</p>
          {d.kind === "conformite" && (
            <div className="mt-2 rounded-lg border border-line p-3 text-sm">
              <p className="font-semibold">Litige de conformité — fiche figée à l&apos;achat{d.spec_snapshot ? ` (version ${d.spec_snapshot.version})` : " : absente (transaction antérieure aux fiches)"}</p>
              {d.spec_snapshot && d.nonconform_keys.length > 0 && (
                <ul className="mt-1 list-disc pl-5">
                  {defsFor(refs.defs, d.spec_snapshot.material).filter((x) => d.nonconform_keys.includes(x.key)).map((x) => (
                    <li key={x.key}>{x.label_fr} — fiche : <strong>{formatSpecValue(x, d.spec_snapshot!.specs[x.key])}</strong> ; contesté par l&apos;acheteur (voir constats et photos)</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {d.photos.length > 0 && <div className="mt-2 flex gap-2">{d.photos.map((p) => <a key={p} href={signedUrl(p)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm underline"><ImageIcon aria-hidden className="h-3.5 w-3.5" /> photo</a>)}</div>}
          {d.resolution_note && <p className="mt-2 text-sm">Décision : {d.resolution_note}</p>}
          {["ouvert", "en_arbitrage"].includes(d.status) && (
            <div className="mt-3 flex flex-col gap-3">
              {d.status === "ouvert" && <form action={disputeArbitrageAction}><input type="hidden" name="id" value={d.id} /><Button variant="secondary">Passer en arbitrage</Button></form>}
              <form action={resolveDisputeAction} className="grid gap-3 sm:grid-cols-[auto_auto_1fr_auto] sm:items-end">
                <input type="hidden" name="id" value={d.id} />
                <Field label="Décision" htmlFor={`o-${d.id}`}><Select id={`o-${d.id}`} name="outcome"><option value="partiel">Remboursement partiel</option><option value="remboursement">Remboursement total</option><option value="liberation">Libérer au vendeur</option></Select></Field>
                <Field label="Montant remboursé (€)" htmlFor={`r-${d.id}`}><Input id={`r-${d.id}`} name="refund_eur" type="number" step="0.01" min="0" /></Field>
                <Field label="Motivation (envoyée aux deux parties)" htmlFor={`n-${d.id}`}><Textarea id={`n-${d.id}`} name="note" required className="min-h-11" /></Field>
                <Button type="submit">Arbitrer</Button>
              </form>
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}
