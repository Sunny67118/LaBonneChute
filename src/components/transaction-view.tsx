import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/server/db";
import { signedUrl } from "@/server/storage";
import type { Org } from "@/server/auth";
import type { TxRow } from "@/server/transactions";
import { Alert, Badge, Button, Card, Field, Input, PageHeader, Select, Textarea } from "./ui";
import { TxStatusBadge } from "./status-badges";
import { MessageThread } from "./message-thread";
import { dateFr, eur, num, weight } from "@/lib/format";
import { confirmReceptionAction, markDeliveredAction, openDisputeAction, rateAction } from "@/app/actions/transactions";

const STEPS: [string, string[]][] = [
  ["Payé (fonds retenus)", ["paye", "a_retirer", "livre", "receptionne", "libere", "litige", "rembourse_partiel"]],
  ["Enlevé / livré", ["livre", "receptionne", "libere", "rembourse_partiel"]],
  ["Réceptionné et pesé", ["receptionne", "libere"]],
  ["Paiement libéré", ["libere"]],
];

export async function TransactionView({ txId, org, role }: { txId: string; org: Org; role: "buyer" | "seller" }) {
  const db = await getDb();
  const tx = await db.one<TxRow & { title: string; lot_reference: string; estimated_weight_kg: string; pickup_address: string | null; counterpart: string; c_address: string | null; c_siret: string | null; c_email: string | null; c_phone: string | null; c_id: string }>(
    `select t.*, l.title, l.reference as lot_reference, l.estimated_weight_kg, l.pickup_address,
       c.name as counterpart, c.address as c_address, c.siret as c_siret, c.email as c_email, c.phone as c_phone, c.id as c_id
     from transactions t join lots l on l.id = t.lot_id
     join organizations c on c.id = (case when $3 = 'buyer' then t.seller_org_id else t.buyer_org_id end)
     where t.id = $1 and (case when $3 = 'buyer' then t.buyer_org_id else t.seller_org_id end) = $2`,
    [txId, org.id, role],
  );
  if (!tx) notFound();
  const [docs, dispute, myRating, shipment] = await Promise.all([
    db.query<{ id: string; kind: string; number: string; storage_path: string; created_at: string; template_variant: string | null }>("select * from documents where transaction_id = $1 and (organization_id = $2 or kind = 'cession') order by created_at", [txId, org.id]),
    db.one<{ id: string; reason: string; status: string; resolution_note: string | null; refund_cents: string | null }>("select * from disputes where transaction_id = $1 order by created_at desc limit 1", [txId]),
    db.one<{ score: number }>("select score from ratings where transaction_id = $1 and rater_org_id = $2", [txId, org.id]),
    db.one<{ carrier_name: string; tracking_ref: string | null; status: string; cost_cents: string }>("select * from shipments where transaction_id = $1", [txId]),
  ]);
  const paid = tx.paid_at != null;
  const back = role === "buyer" ? `/app/acheter/achats/${txId}` : `/app/vendre/ventes/${txId}`;
  const canReceive = role === "buyer" && ["paye", "a_retirer", "livre"].includes(tx.status);
  const canDispute = ["paye", "a_retirer", "livre", "receptionne"].includes(tx.status) && !tx.released_at;
  const canRate = ["libere", "rembourse_partiel", "receptionne"].includes(tx.status) && !myRating;
  return (
    <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
      <div className="flex flex-col gap-4">
        <PageHeader title={tx.title} subtitle={<>Transaction {tx.reference} — <TxStatusBadge status={tx.status} /> {tx.payment_mode === "simule" && <Badge tone="orange">paiement simulé</Badge>}</>} />
        <Card>
          <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Avancement">
            {STEPS.map(([label, states], i) => {
              const done = states.includes(tx.status);
              return (
                <li key={label} className={`rounded-lg border p-2 text-xs ${done ? "border-green bg-green-soft font-semibold" : "border-border text-muted"}`}>
                  {done ? "✓" : i + 1}. {label}
                </li>
              );
            })}
          </ol>
          {tx.status === "en_attente_paiement" && role === "buyer" && <div className="mt-3"><Alert>Paiement non finalisé. <Link className="font-semibold underline" href={`/app/acheter/paiement/${tx.id}`}>Payer maintenant</Link></Alert></div>}
          {tx.auto_release_at && !tx.released_at && tx.status !== "litige" && <p className="mt-3 text-sm text-muted">Sans litige, le paiement sera libéré automatiquement le {dateFr(tx.auto_release_at)}.</p>}
        </Card>
        {dispute && (
          <Alert tone={dispute.status.startsWith("resolu") ? "green" : "red"}>
            <strong>Litige</strong> ({dispute.status.replace(/_/g, " ")}) : {dispute.reason}
            {dispute.resolution_note && <><br />Décision : {dispute.resolution_note} {dispute.refund_cents && `— remboursement ${eur(dispute.refund_cents)}`}</>}
          </Alert>
        )}
        <Card>
          <h2 className="mb-2 font-bold">{role === "buyer" ? "Vendeur" : "Acheteur"}</h2>
          {paid ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
              <dt className="text-muted">Raison sociale</dt><dd className="font-semibold">{tx.counterpart}</dd>
              <dt className="text-muted">SIRET</dt><dd>{tx.c_siret ?? "—"}</dd>
              <dt className="text-muted">Adresse</dt><dd>{tx.c_address ?? "—"}</dd>
              <dt className="text-muted">Contact</dt><dd>{[tx.c_email, tx.c_phone].filter(Boolean).join(" — ") || "via la messagerie"}</dd>
              {role === "buyer" && <><dt className="text-muted">Lieu d&apos;enlèvement</dt><dd className="font-semibold">{tx.pickup_address ?? tx.c_address}</dd></>}
            </dl>
          ) : (
            <p className="text-sm text-muted">Coordonnées complètes révélées après paiement.</p>
          )}
          <p className="mt-3 text-sm">
            {tx.logistics === "enlevement" ? <>🚚 <strong>Enlèvement direct</strong> — créneau proposé : {dateFr(tx.pickup_slot, true)}</> : <>📦 <strong>Livraison</strong> {shipment && `— ${shipment.carrier_name}, suivi ${shipment.tracking_ref ?? "à venir"} (${shipment.status})`}</>}
          </p>
          {tx.distance_km && <p className="text-sm text-muted">Distance : {num(tx.distance_km, 0)} km</p>}
        </Card>
        {canReceive && (
          <Card>
            <h2 className="mb-2 font-bold">Confirmer la réception</h2>
            <p className="mb-3 text-sm text-muted">Pesez la matière : <strong>la pesée fait foi</strong>. La confirmation libère le paiement au vendeur. En cas de problème, ouvrez plutôt un litige.</p>
            <form action={confirmReceptionAction} className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <input type="hidden" name="tx_id" value={tx.id} />
              <Field label="Poids réel pesé (kg)" htmlFor="kg"><Input id="kg" name="actual_weight_kg" type="number" step="0.1" min="0.1" required defaultValue={Number(tx.estimated_weight_kg)} /></Field>
              <Button type="submit" variant="green">✓ Matière reçue et conforme</Button>
            </form>
          </Card>
        )}
        {role === "seller" && tx.status === "paye" && tx.logistics === "livraison" && (
          <Card><form action={markDeliveredAction}><input type="hidden" name="tx_id" value={tx.id} /><Button variant="secondary">Signaler la livraison effectuée</Button></form></Card>
        )}
        {canRate && (
          <Card>
            <h2 className="mb-2 font-bold">Noter {role === "buyer" ? "le vendeur" : "l'acheteur"}</h2>
            <form action={rateAction} className="grid gap-3 sm:grid-cols-[auto_1fr_auto] sm:items-end">
              <input type="hidden" name="tx_id" value={tx.id} />
              <input type="hidden" name="back" value={back} />
              <Field label="Note" htmlFor="score"><Select id="score" name="score" defaultValue="5">{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{"★".repeat(n)}</option>)}</Select></Field>
              <Field label="Commentaire" htmlFor="cm"><Input id="cm" name="comment" /></Field>
              <Button type="submit" variant="secondary">Envoyer</Button>
            </form>
          </Card>
        )}
        <Card>
          <h2 className="mb-3 font-bold">Messages</h2>
          <MessageThread lotId={tx.lot_id} buyerOrgId={tx.buyer_org_id} viewerOrgId={org.id} back={back} />
        </Card>
      </div>
      <aside className="flex flex-col gap-4">
        <Card>
          <h2 className="mb-2 font-bold">Montants</h2>
          <dl className="grid grid-cols-[1fr_auto] gap-1 text-sm">
            <dt>Prix du lot</dt><dd>{eur(tx.lot_price_cents)}</dd>
            {role === "buyer" ? (
              <>
                <dt>Frais de service</dt><dd>{eur(tx.buyer_fee_cents)}</dd>
                {Number(tx.delivery_cost_cents) > 0 && (<><dt>Livraison</dt><dd>{eur(tx.delivery_cost_cents)}</dd></>)}
                <dt className="font-bold">Total payé</dt><dd className="font-bold">{eur(tx.buyer_total_cents)}</dd>
              </>
            ) : (
              <>
                <dt>Commission ({tx.seller_plan})</dt><dd>− {eur(tx.seller_commission_cents)}</dd>
                <dt className="font-bold">Net pour vous</dt><dd className="font-bold text-green">{eur(tx.seller_net_cents)}</dd>
              </>
            )}
            {Number(tx.refunded_cents) > 0 && (<><dt>Remboursé</dt><dd>{eur(tx.refunded_cents)}</dd></>)}
          </dl>
          {tx.actual_weight_kg && <p className="mt-2 text-sm">Poids pesé : <strong>{weight(tx.actual_weight_kg)}</strong> (estimé {weight(tx.estimated_weight_kg)})</p>}
        </Card>
        <Card>
          <h2 className="mb-2 font-bold">Documents</h2>
          {docs.length === 0 ? <p className="text-sm text-muted">Générés au paiement.</p> : (
            <ul className="flex flex-col gap-1 text-sm">
              {docs.map((d) => (
                <li key={d.id}><a className="underline" href={signedUrl(d.storage_path)} target="_blank" rel="noreferrer">📄 {d.kind === "cession" ? "Certificat de cession" : d.kind === "facture" ? "Facture" : d.kind} {d.number}</a>{d.template_variant?.endsWith("pesee") && <Badge className="ml-1">après pesée</Badge>}</li>
              ))}
            </ul>
          )}
          {role === "seller" && paid && <Link href="/app/documents" className="mt-2 block text-sm underline">Registre des déchets →</Link>}
        </Card>
        {canDispute && (
          <Card>
            <details>
              <summary className="cursor-pointer font-bold text-danger">Signaler un problème (litige)</summary>
              <form action={openDisputeAction} className="mt-3 flex flex-col gap-3" encType="multipart/form-data">
                <input type="hidden" name="tx_id" value={tx.id} />
                <input type="hidden" name="back" value={back} />
                <Field label="Que se passe-t-il ?" htmlFor="r"><Textarea id="r" name="reason" required minLength={10} /></Field>
                <Field label="Photos (facultatif)" htmlFor="ph"><Input id="ph" name="photos" type="file" accept="image/*" multiple /></Field>
                <Button type="submit" variant="danger">Ouvrir un litige</Button>
              </form>
            </details>
          </Card>
        )}
      </aside>
    </div>
  );
}
