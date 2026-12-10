import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/server/db";
import { signedUrl } from "@/server/storage";
import type { Org } from "@/server/auth";
import type { TxRow } from "@/server/transactions";
import { Package, Star, Truck, ShieldCheck, Scale, AlertTriangle } from "lucide-react";
import { Alert, Badge, Button, Card, Field, Input, PageHeader, Select, Textarea, Timeline } from "./ui";
import { DocStack, EscrowLock, SuccessRing, type EscrowState } from "./tx-motion";
import { txSteps } from "@/lib/tx-steps";
import { TxStatusBadge } from "./status-badges";
import { AskChuti } from "./chuti/ask-chuti";
import { MessageThread } from "./message-thread";
import { dateFr, eur, num, weight } from "@/lib/format";
import { confirmReceptionAction, markDeliveredAction, openDisputeAction, rateAction } from "@/app/actions/transactions";
import { ProfileLink } from "./profile/profile-link";
import { loadSpecRefs } from "@/server/specs";
import { defsFor, formatSpecValue, isFilled, type Specs } from "@/lib/specs";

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
  const steps = txSteps(tx.status, tx.logistics);
  const snap = (tx as unknown as { spec_snapshot: { version: number; material: string; specs: Specs } | null }).spec_snapshot;
  const snapDefs = snap ? defsFor((await loadSpecRefs()).defs, snap.material).filter((d) => isFilled(snap.specs[d.key])) : [];
  const escrow: EscrowState = tx.status === "en_attente_paiement" || tx.status === "annule" ? "pending" : tx.status === "libere" ? "released" : tx.status.startsWith("rembourse") ? "refunded" : "held";
  const hints = [tx.paid_at ? dateFr(tx.paid_at) : undefined, tx.logistics === "enlevement" && tx.pickup_slot ? dateFr(tx.pickup_slot, true) : undefined, tx.received_at ? dateFr(tx.received_at) : undefined, tx.released_at ? dateFr(tx.released_at) : undefined];
  const docItems = docs.map((d) => ({
    id: d.id,
    label: d.kind === "cession" ? "Certificat de cession" : d.kind === "facture" ? "Facture" : d.kind === "bordereau" ? "Bordereau" : d.kind,
    number: d.number,
    href: signedUrl(d.storage_path),
    badge: d.template_variant?.endsWith("pesee") ? "après pesée" : undefined,
  }));
  return (
    <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
      <div className="flex flex-col gap-4">
        <PageHeader
          eyebrow={role === "buyer" ? "Achat" : "Vente"}
          title={tx.title}
          subtitle={<span className="inline-flex flex-wrap items-center gap-2">Transaction <span className="tabular">{tx.reference}</span> <TxStatusBadge status={tx.status} /> <AskChuti question={`Que signifie le statut de ma transaction ${tx.reference} et quelle est la prochaine étape ?`} topic="Statut de transaction" step={`transaction-${tx.status}`} compact /> {tx.payment_mode === "simule" && <Badge tone="warning">paiement simulé</Badge>}</span>}
        />
        <Card className="flex flex-col gap-5">
          {tx.status === "libere" ? (
            <SuccessRing label={role === "buyer" ? "Transaction terminée" : "Paiement reçu"} sub={tx.released_at ? `Libéré le ${dateFr(tx.released_at)}` : undefined} />
          ) : (
            <EscrowLock state={escrow} />
          )}
          <Timeline steps={steps.steps.map((label, i) => ({ label, hint: hints[i] }))} current={steps.current} failed={tx.status === "litige"} />
          {tx.status === "en_attente_paiement" && role === "buyer" && <Alert>Paiement non finalisé. <Link className="font-semibold underline" href={`/app/acheter/paiement/${tx.id}`}>Payer maintenant</Link></Alert>}
          {tx.auto_release_at && !tx.released_at && tx.status !== "litige" && <p className="text-sm text-text-2">Sans litige, le paiement sera libéré automatiquement le {dateFr(tx.auto_release_at)}.</p>}
        </Card>
        {dispute && (
          <Alert tone={dispute.status.startsWith("resolu") ? "green" : "red"}>
            <strong>Litige</strong> ({dispute.status.replace(/_/g, " ")}) : {dispute.reason}
            {dispute.resolution_note && <><br />Décision : {dispute.resolution_note} {dispute.refund_cents && `— remboursement ${eur(dispute.refund_cents)}`}</>}
          </Alert>
        )}
        <Card>
          <h2 className="mb-3 font-display font-semibold">{role === "buyer" ? "Vendeur" : "Acheteur"}</h2>
          {paid ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
              <dt className="text-text-2">Raison sociale</dt><dd><ProfileLink orgId={tx.c_id} name={tx.counterpart} /></dd>
              <dt className="text-text-2">SIRET</dt><dd>{tx.c_siret ?? "—"}</dd>
              <dt className="text-text-2">Adresse</dt><dd>{tx.c_address ?? "—"}</dd>
              <dt className="text-text-2">Contact</dt><dd>{[tx.c_email, tx.c_phone].filter(Boolean).join(" — ") || "via la messagerie"}</dd>
              {role === "buyer" && <><dt className="text-text-2">Lieu d&apos;enlèvement</dt><dd className="font-semibold">{tx.pickup_address ?? tx.c_address}</dd></>}
            </dl>
          ) : (
            <p className="text-sm text-text-2"><ProfileLink orgId={tx.c_id} name={tx.counterpart} /> — coordonnées complètes révélées après paiement.</p>
          )}
          <p className="mt-3 text-sm">
            {tx.logistics === "enlevement" ? <span className="inline-flex items-center gap-1.5"><Truck aria-hidden className="h-4 w-4 text-accent" /><strong>Enlèvement direct</strong> — créneau proposé : {dateFr(tx.pickup_slot, true)}</span> : <span className="inline-flex items-center gap-1.5"><Package aria-hidden className="h-4 w-4 text-accent" /><strong>Livraison</strong> {shipment && `— ${shipment.carrier_name}, suivi ${shipment.tracking_ref ?? "à venir"} (${shipment.status})`}</span>}
          </p>
          {tx.distance_km && <p className="text-sm text-text-2">Distance : {num(tx.distance_km, 0)} km</p>}
        </Card>
        {canReceive && (
          <Card>
            <h2 className="mb-2 flex items-center gap-2 font-display font-semibold"><Scale aria-hidden className="h-5 w-5 text-accent" /> Confirmer la réception</h2>
            <p className="mb-3 text-sm text-text-2">Pesez la matière : <strong>la pesée fait foi</strong>. La confirmation libère le paiement au vendeur. En cas de problème, ouvrez plutôt un litige.</p>
            <form action={confirmReceptionAction} className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <input type="hidden" name="tx_id" value={tx.id} />
              <Field label="Poids réel pesé (kg)" htmlFor="kg"><Input id="kg" name="actual_weight_kg" type="number" step="0.1" min="0.1" required defaultValue={Number(tx.estimated_weight_kg)} /></Field>
              <Button type="submit" variant="green"><ShieldCheck aria-hidden className="h-4 w-4" /> Matière reçue et conforme</Button>
            </form>
          </Card>
        )}
        {role === "seller" && tx.status === "paye" && tx.logistics === "livraison" && (
          <Card><form action={markDeliveredAction}><input type="hidden" name="tx_id" value={tx.id} /><Button variant="secondary">Signaler la livraison effectuée</Button></form></Card>
        )}
        {canRate && (
          <Card>
            <h2 className="mb-2 flex items-center gap-2 font-display font-semibold"><Star aria-hidden className="h-5 w-5 text-accent" /> Noter {role === "buyer" ? "le vendeur" : "l'acheteur"}</h2>
            <form action={rateAction} className="grid gap-3 sm:grid-cols-[auto_1fr_auto] sm:items-end">
              <input type="hidden" name="tx_id" value={tx.id} />
              <input type="hidden" name="back" value={back} />
              <Field label="Note" htmlFor="score"><Select id="score" name="score" defaultValue="5">{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} / 5</option>)}</Select></Field>
              <Field label="Commentaire" htmlFor="cm"><Input id="cm" name="comment" /></Field>
              <Button type="submit" variant="secondary">Envoyer</Button>
            </form>
          </Card>
        )}
        <Card>
          <h2 className="mb-3 font-display font-semibold">Messages</h2>
          <MessageThread lotId={tx.lot_id} buyerOrgId={tx.buyer_org_id} viewerOrgId={org.id} back={back} />
        </Card>
      </div>
      <aside className="flex flex-col gap-4">
        <Card>
          <h2 className="mb-3 font-display font-semibold">Montants</h2>
          <dl className="tabular grid grid-cols-[1fr_auto] gap-1.5 text-sm">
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
                <dt className="font-bold">Net pour vous</dt><dd className="tabular font-display text-lg font-bold text-success">{eur(tx.seller_net_cents)}</dd>
              </>
            )}
            {Number(tx.refunded_cents) > 0 && (<><dt>Remboursé</dt><dd>{eur(tx.refunded_cents)}</dd></>)}
          </dl>
          {tx.actual_weight_kg && <p className="mt-2 text-sm">Poids pesé : <strong>{weight(tx.actual_weight_kg)}</strong> (estimé {weight(tx.estimated_weight_kg)})</p>}
        </Card>
        <Card>
          <h2 className="mb-3 font-display font-semibold">Documents</h2>
          {docItems.length === 0 ? <p className="text-sm text-text-2">Générés automatiquement au paiement.</p> : <DocStack docs={docItems} />}
          {role === "seller" && paid && <Link href="/app/documents" className="mt-2 block text-sm underline">Registre des déchets →</Link>}
          {role === "seller" && ["libere", "receptionne", "rembourse_partiel"].includes(tx.status) && (
            <Link href={`/app/vendre/lots/${tx.lot_id}/remettre`} className="mt-2 block text-sm font-semibold text-accent underline">Remettre en vente ce type de lot →</Link>
          )}
        </Card>
        {canDispute && (
          <Card>
            <details>
              <summary className="flex cursor-pointer items-center gap-2 font-semibold text-danger"><AlertTriangle aria-hidden className="h-4 w-4" /> Signaler un problème (litige)</summary>
              <form action={openDisputeAction} className="mt-3 flex flex-col gap-3" encType="multipart/form-data">
                <input type="hidden" name="tx_id" value={tx.id} />
                <input type="hidden" name="back" value={back} />
                <Field label="Type de problème" htmlFor="dk">
                  <Select id="dk" name="kind" defaultValue={snap ? "conformite" : "general"}>
                    <option value="conformite">La matière reçue diffère de la fiche technique</option>
                    <option value="general">Autre problème (quantité, enlèvement, livraison…)</option>
                  </Select>
                </Field>
                {snap && snapDefs.length > 0 && (
                  <fieldset className="flex flex-col gap-1 text-sm">
                    <legend className="mb-1 font-semibold">Points non conformes à la fiche figée à l&apos;achat (version {snap.version})</legend>
                    {snapDefs.slice(0, 20).map((d) => (
                      <label key={d.key} className="flex items-start gap-2">
                        <input type="checkbox" name="nonconform" value={d.key} className="mt-0.5 h-4 w-4 accent-[var(--accent)]" />
                        <span>{d.label_fr} : <span className="text-text-2">{formatSpecValue(d, snap.specs[d.key])}</span></span>
                      </label>
                    ))}
                  </fieldset>
                )}
                <Field label="Que se passe-t-il ? (constats, mesures)" htmlFor="r"><Textarea id="r" name="reason" required minLength={10} /></Field>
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
