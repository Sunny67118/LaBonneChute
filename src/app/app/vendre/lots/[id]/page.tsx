import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrg } from "@/server/auth";
import { getDb } from "@/server/db";
import { findEligibleBuyers, type LotRow } from "@/server/lots";
import { suggestPrice } from "@/server/pricing-service";
import { Alert, Badge, Button, Card, Field, Flash, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { LotStatusBadge } from "@/components/status-badges";
import { LotPhotos } from "@/components/lot-photos";
import { LotPhotoEditor } from "@/components/photos/lot-photo-editor";
import { listLotPhotos, toView, MAX_PHOTOS } from "@/server/photos";
import { MessageThread } from "@/components/message-thread";
import { CONDITIONS, LEGAL_QUALIFICATIONS, conditionLabel, dateFr, eur, legalLabel, materialLabel, weight } from "@/lib/format";
import { lotStatusAction, updateLotAction } from "@/app/actions/lots";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await requireOrg();
  const db = await getDb();
  const lot = await db.one<LotRow>("select * from lots where id = $1 and seller_org_id = $2", [id, ctx.org.id]);
  if (!lot) notFound();
  const [buyers, sugg, tx, threads, photos] = await Promise.all([
    findEligibleBuyers(lot),
    suggestPrice({ material: lot.material, form: lot.form, weightKg: Number(lot.estimated_weight_kg), pricePerTonneCents: Number(lot.price_per_t_cents), sellerOrgId: ctx.org.id }),
    db.one<{ id: string; status: string }>("select id, status from transactions where lot_id = $1 and status not in ('annule') order by created_at desc limit 1", [id]),
    db.query<{ buyer: string; name: string; n: number }>(
      "select m.thread_buyer_org_id as buyer, o.name, count(*)::int as n from messages m join organizations o on o.id = m.thread_buyer_org_id where m.lot_id = $1 group by 1, 2",
      [id],
    ),
    listLotPhotos(id),
  ]);
  const editable = ["brouillon", "publie", "expire"].includes(lot.status);
  const c = sugg.comparison;
  return (
    <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
      <div className="flex flex-col gap-4">
        <PageHeader title={lot.title} subtitle={<>Réf. {lot.reference} — <LotStatusBadge status={lot.status} /></>} />
        <Flash sp={sp} />
        {!ctx.org.stripe_onboarded && <Alert>Pour être payé, finalisez votre compte de paiement (Stripe) dans <Link className="underline" href="/app/compte">Paramètres</Link>. Vous pouvez publier dès maintenant.</Alert>}
        {tx && <Alert tone="green">Ce lot fait l&apos;objet d&apos;une vente. <Link className="font-semibold underline" href={`/app/vendre/ventes/${tx.id}`}>Voir la vente →</Link></Alert>}
        <LotPhotos lotId={lot.id} material={lot.material} />
        {photos.length === 0 && <Alert>Ce lot n&apos;a aucune photo : ajoutez-en au moins une pour pouvoir le publier.</Alert>}
        {editable && (
          <details className="rounded-xl border border-line bg-bg-2 p-4" open={photos.length === 0}>
            <summary className="cursor-pointer font-bold">Gérer les photos ({photos.length}/{MAX_PHOTOS})</summary>
            <div className="mt-3">
              <LotPhotoEditor lotId={lot.id} initial={photos.map(toView)} published={lot.status !== "brouillon"} />
            </div>
          </details>
        )}
        <Card>
          <h2 className="mb-3 font-bold">Fiche descriptive</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
            <dt className="text-muted">Matière</dt><dd>{materialLabel(lot.material)} {lot.grade && `— ${lot.grade}`}</dd>
            <dt className="text-muted">Forme</dt><dd>{lot.form ?? "—"}</dd>
            <dt className="text-muted">État</dt><dd>{conditionLabel(lot.condition)}</dd>
            <dt className="text-muted">Dimensions</dt><dd>{lot.dimensions ?? "—"}</dd>
            <dt className="text-muted">Conditionnement</dt><dd>{lot.packaging ?? "—"}</dd>
            <dt className="text-muted">Poids estimé</dt><dd>{weight(lot.estimated_weight_kg)} {lot.actual_weight_kg && <Badge tone="green">Pesé : {weight(lot.actual_weight_kg)}</Badge>}</dd>
            <dt className="text-muted">Prix</dt><dd className="font-semibold">{eur(lot.total_price_cents)} ({eur(lot.price_per_t_cents, { decimals: false })}/t)</dd>
            <dt className="text-muted">Qualification</dt><dd>{legalLabel(lot.legal_qualification)}</dd>
            <dt className="text-muted">Source</dt><dd>{lot.source}{lot.ai_confidence && ` — confiance IA ${Math.round(Number(lot.ai_confidence) * 100)} %`}</dd>
            <dt className="text-muted">Publié le</dt><dd>{dateFr(lot.published_at)} {lot.expires_at && `— expire le ${dateFr(lot.expires_at)}`}</dd>
          </dl>
        </Card>
        {editable && (
          <Card>
            <h2 className="mb-3 font-bold">Modifier</h2>
            <form action={updateLotAction} className="grid gap-4 sm:grid-cols-2">
              <input type="hidden" name="id" value={lot.id} />
              <div className="sm:col-span-2"><Field label="Titre" htmlFor="title"><Input id="title" name="title" defaultValue={lot.title} /></Field></div>
              <Field label="Poids estimé (kg)" htmlFor="w"><Input id="w" name="estimated_weight_kg" type="number" min={1} defaultValue={Number(lot.estimated_weight_kg)} /></Field>
              <Field label="Prix (€/t)" htmlFor="p" hint={sugg.suggestedPerTonneCents ? `Suggéré : ${eur(sugg.suggestedPerTonneCents, { decimals: false })}/t` : undefined}><Input id="p" name="price_per_t_eur" type="number" min={0} defaultValue={Number(lot.price_per_t_cents) / 100} /></Field>
              <Field label="État" htmlFor="cond"><Select id="cond" name="condition" defaultValue={lot.condition}>{CONDITIONS.map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</Select></Field>
              <Field label="Qualification juridique" htmlFor="lq"><Select id="lq" name="legal_qualification" defaultValue={lot.legal_qualification}>{LEGAL_QUALIFICATIONS.map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</Select></Field>
              <Field label="Dimensions" htmlFor="dim"><Input id="dim" name="dimensions" defaultValue={lot.dimensions ?? ""} /></Field>
              <Field label="Conditionnement" htmlFor="pk"><Input id="pk" name="packaging" defaultValue={lot.packaging ?? ""} /></Field>
              <div className="sm:col-span-2"><Field label="Description" htmlFor="d"><Textarea id="d" name="description" defaultValue={lot.description ?? ""} /></Field></div>
              <Button type="submit" variant="secondary" className="sm:col-span-2">Enregistrer</Button>
            </form>
          </Card>
        )}
        {threads.length > 0 && (
          <Card>
            <h2 className="mb-3 font-bold">Messages d&apos;acheteurs</h2>
            {threads.map((t) => (
              <details key={t.buyer} open={sp.fil === t.buyer || threads.length === 1} className="mb-3 rounded-lg border border-border p-3">
                <summary className="cursor-pointer font-semibold">{t.name} ({t.n})</summary>
                <div className="mt-3"><MessageThread lotId={lot.id} buyerOrgId={t.buyer} viewerOrgId={ctx.org.id} back={`/app/vendre/lots/${lot.id}?fil=${t.buyer}`} /></div>
              </details>
            ))}
          </Card>
        )}
      </div>
      <aside className="flex flex-col gap-4">
        <Card>
          <h2 className="font-bold">Actions</h2>
          <div className="mt-3 flex flex-col gap-2">
            {(lot.status === "brouillon" || lot.status === "expire") && (
              <form action={lotStatusAction}><input type="hidden" name="id" value={lot.id} /><input type="hidden" name="to" value="publie" /><Button className="w-full">{lot.status === "expire" ? "Republier" : "Publier"}</Button></form>
            )}
            {lot.status === "publie" && (
              <form action={lotStatusAction}><input type="hidden" name="id" value={lot.id} /><input type="hidden" name="to" value="annule" /><Button variant="secondary" className="w-full">Retirer l&apos;annonce</Button></form>
            )}
          </div>
        </Card>
        <Card>
          <h2 className="font-bold">Au ferrailleur vs avec La Bonne Chute</h2>
          {sugg.referenceWarning && <p className="mt-2 text-sm text-orange">{sugg.referenceWarning}</p>}
          {c ? (
            <ul className="mt-2 text-sm">
              <li>Au recycleur : {c.recyclerCents.min < 0 ? `vous payez ${eur(-c.recyclerCents.max, { decimals: false })} à ${eur(-c.recyclerCents.min, { decimals: false })}` : `${eur(c.recyclerCents.min, { decimals: false })} à ${eur(c.recyclerCents.max, { decimals: false })}`}</li>
              <li>Avec La Bonne Chute : <strong>{eur(c.netCents.min, { decimals: false })} nets</strong> (commission {Math.round(sugg.sellerCommissionRate * 100)} %)</li>
              <li className="font-bold text-green">Gain : {eur(c.gainCents.max, { decimals: false })} à {eur(c.gainCents.min, { decimals: false })}</li>
            </ul>
          ) : <p className="mt-2 text-sm text-muted">Pas de prix recycleur de référence pour cette matière.</p>}
          {sugg.warning && <p className="mt-2 text-sm text-orange">{sugg.warning}</p>}
        </Card>
        <Card>
          <h2 className="font-bold">Acheteurs intéressés à proximité</h2>
          <p className="mt-1 text-3xl font-extrabold">{buyers.length}</p>
          <p className="text-sm text-muted">organisation(s) avec une alerte {materialLabel(lot.material).toLowerCase()} dans leur rayon. Leur identité reste confidentielle.</p>
        </Card>
      </aside>
    </div>
  );
}
