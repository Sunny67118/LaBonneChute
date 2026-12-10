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
import { addDocumentAction, addSpecQaAction, documentAction, extractDocumentAction, saveTemplateFromLotAction, updateLotSpecsAction } from "@/app/actions/specs";
import { certifiedInfo, hazardQuestionsFor, loadSpecRefs } from "@/server/specs";
import { DOC_KINDS, listLotDocuments } from "@/server/lot-documents";
import { defsFor, type ProvenanceMap, type Specs } from "@/lib/specs";
import { LotSpecEditor, ExtractButton } from "@/components/specs/lot-spec-editor";
import { SpecSheet } from "@/components/specs/spec-sheet";
import { HazardFields } from "@/components/specs/hazard-fields";
import { RepublishChecklist } from "@/components/republish/checklist";
import { priceReferences, refreshChecks, soldCount } from "@/server/republish";
import type { RepublishChecks } from "@/lib/republish";
import { CopyPlus } from "lucide-react";
import { flowOfLot } from "@/server/flows";
import { setLotFlowAction } from "@/app/actions/flows";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await requireOrg();
  const db = await getDb();
  const lot = await db.one<LotRow & { source_lot_id: string | null; available_from: string | null; republish_checks: RepublishChecks | null }>("select * from lots where id = $1 and seller_org_id = $2", [id, ctx.org.id]);
  if (!lot) notFound();
  // Remise en vente (chantier M) : liste « à confirmer » tant que le brouillon n'est pas publié.
  const republishing = lot.status === "brouillon" && lot.republish_checks ? await refreshChecks(lot.id, db) : null;
  const [priceRefs, copied, pendingDocs, sold, source] = await Promise.all([
    republishing ? priceReferences(ctx.org.id, { ...lot, republish_checks: republishing }) : null,
    db.one<{ n: number }>("select count(*)::int n from lot_photos where lot_id = $1 and not confirmed", [id]),
    db.one<{ n: number }>("select count(*)::int n from lot_documents where lot_id = $1 and not confirmed and copied_from is not null", [id]),
    soldCount(id, db),
    lot.source_lot_id ? db.one<{ id: string; reference: string }>("select id, reference from lots where id = $1", [lot.source_lot_id]) : null,
  ]);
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
  const refs = await loadSpecRefs();
  const famDefs = defsFor(refs.defs, lot.material, lot.condition);
  const cert = await certifiedInfo(lot.id, db);
  const docs = await listLotDocuments(lot.id, { isOwner: true, loggedIn: true });
  const specs = (lot.specs ?? {}) as Specs;
  const prov = (lot.spec_provenance ?? {}) as ProvenanceMap;
  const qa = ((lot as unknown as { spec_qa: { q: string; a: string }[] }).spec_qa ?? []);
  const sensitiveDefs = famDefs.filter((d) => d.sensitive || d.section === "composition" || d.section === "proprietes");
  const c = sugg.comparison;
  // Flux récurrent (L1) : rattachement proposé à confirmer ou corriger.
  const flow = await flowOfLot(id, db);
  const flowChoices = flow
    ? await db.query<{ id: string; label: string }>("select id, label from supply_flows where organization_id = $1 and material = $2 and status <> 'archive' and not demo order by label", [ctx.org.id, lot.material])
    : [];
  return (
    <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
      <div className="flex flex-col gap-4">
        <PageHeader title={lot.title} subtitle={<>Réf. {lot.reference} — <LotStatusBadge status={lot.status} /></>} />
        <Flash sp={sp} />
        {!ctx.org.stripe_onboarded && <Alert>Pour être payé, finalisez votre compte de paiement (Stripe) dans <Link className="underline" href="/app/compte">Paramètres</Link>. Vous pouvez publier dès maintenant.</Alert>}
        {flow && (
          <Card className="flex flex-col gap-2 p-4">
            <p className="text-sm">
              Flux : <Link href={`/app/vendre/flux/${flow.flow_id}`} className="font-semibold underline">{flow.label}</Link> ({flow.n} lot{flow.n > 1 ? "s" : ""}){" "}
              {flow.confirmed ? <Badge tone="green">confirmé</Badge> : <Badge tone="warning">proposé automatiquement</Badge>}
            </p>
            {!flow.confirmed && (
              <form action={setLotFlowAction} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="lot_id" value={lot.id} />
                <label className="flex flex-col gap-1 text-sm">Ce lot fait partie de la source régulière
                  <Select name="flow" defaultValue={flow.flow_id}>
                    {flowChoices.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                    <option value="new">Une nouvelle source à part</option>
                  </Select>
                </label>
                <Button variant="secondary">Confirmer</Button>
              </form>
            )}
          </Card>
        )}
        {republishing && priceRefs && <RepublishChecklist lot={lot} checks={republishing} copiedPhotos={copied?.n ?? 0} pendingDocs={pendingDocs?.n ?? 0} price={priceRefs} />}
        {(source || sold > 0) && (
          <p className="text-sm text-text-2">
            {source && <>Remis en vente depuis le lot <Link className="underline" href={`/app/vendre/lots/${source.id}`}>{source.reference}</Link>. </>}
            {sold > 0 && <>Série déjà vendue {sold} fois.</>}
          </p>
        )}
        {lot.available_from && lot.status !== "brouillon" && new Date(lot.available_from) > new Date() && <Alert tone="info">Dépôt programmé : affiché « Disponible à partir du {new Date(lot.available_from).toLocaleDateString("fr-FR")} », non achetable avant cette date.</Alert>}
        {tx && <Alert tone="green">Ce lot fait l&apos;objet d&apos;une vente. <Link className="font-semibold underline" href={`/app/vendre/ventes/${tx.id}`}>Voir la vente →</Link></Alert>}
        <LotPhotos lotId={lot.id} material={lot.material} />
        {photos.length === 0 && <Alert>Ce lot n&apos;a aucune photo : ajoutez-en au moins une pour pouvoir le publier.</Alert>}
        {editable && (
          <details id="photos" className="rounded-xl border border-line bg-bg-2 p-4" open={photos.length === 0 || !!republishing}>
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
        <Card id="fiche">
          <h2 className="mb-3 font-bold">Fiche technique</h2>
          {editable ? (
            <LotSpecEditor
              lotId={lot.id}
              action={updateLotSpecsAction}
              defs={famDefs}
              family={lot.material}
              grades={refs.grades}
              ranges={refs.ranges}
              initialSpecs={specs}
              initialProv={prov}
              hasConfirmedCertificate={cert.hasConfirmedCertificate}
              weightKg={Number(lot.estimated_weight_kg)}
            />
          ) : (
            <SpecSheet defs={famDefs} specs={specs} provenance={prov} score={lot.completeness ?? 0} label={lot.spec_label ?? "base"} version={lot.spec_version} docs={docs} qa={qa} />
          )}
          <form action={saveTemplateFromLotAction} className="mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-3">
            <input type="hidden" name="id" value={lot.id} />
            <Field label="Enregistrer comme fiche modèle" htmlFor="tpl"><Input id="tpl" name="name" placeholder={lot.title.slice(0, 60)} /></Field>
            <Button type="submit" variant="secondary">Enregistrer le modèle</Button>
          </form>
        </Card>

        <Card id="documents">
          <h2 className="mb-1 font-bold">Documents joints ({docs.length})</h2>
          <p className="mb-3 text-sm text-text-2">Certificat matière, rapport d&apos;analyse, FDS… Un certificat confirmé fait passer les valeurs qu&apos;il justifie en « Certificat joint ».</p>
          <ul className="mb-4 flex flex-col gap-3">
            {docs.map((d) => (
              <li key={d.id} className="rounded-lg border border-line p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{d.label}</span>
                  <span className="text-text-3">{d.filename}</span>
                  {d.demo && <Badge tone="warning">Document de démonstration</Badge>}
                  {!d.confirmed && <Badge tone="warning">Repris d&apos;un lot précédent — à confirmer (invisible des acheteurs)</Badge>}
                  {d.url && <a className="text-accent underline" href={d.url}>Ouvrir</a>}
                </div>
                {d.justifies.length > 0 && <p className="mt-1 text-xs text-text-3">Justifie : {d.justifies.map((k) => famDefs.find((x) => x.key === k)?.label_fr ?? k).join(", ")}</p>}
                {editable && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {!d.confirmed && (
                      <form action={documentAction}><input type="hidden" name="id" value={lot.id} /><input type="hidden" name="doc" value={d.id} /><input type="hidden" name="op" value="confirm" /><Button variant="secondary">Confirmer : valable pour ce lot</Button></form>
                    )}
                    <form action={documentAction}><input type="hidden" name="id" value={lot.id} /><input type="hidden" name="doc" value={d.id} /><input type="hidden" name="op" value="delete" /><Button variant="ghost">Supprimer</Button></form>
                    {d.mime.startsWith("image/") && <ExtractButton lotId={lot.id} docId={d.id} extract={extractDocumentAction} apply={updateLotSpecsAction} currentSpecs={specs} currentProv={prov} family={lot.material} />}
                  </div>
                )}
              </li>
            ))}
          </ul>
          {editable && (
            <form action={addDocumentAction} className="grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="id" value={lot.id} />
              <Field label="Type de document" htmlFor="kind"><Select id="kind" name="kind">{DOC_KINDS.map((k) => <option key={k.code} value={k.code}>{k.label}</option>)}</Select></Field>
              <Field label="Fichier (PDF, JPEG, PNG, WebP — 4 Mo max.)" htmlFor="file"><Input id="file" name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" capture="environment" required /></Field>
              {sensitiveDefs.length > 0 && (
                <fieldset className="sm:col-span-2">
                  <legend className="mb-1 text-sm font-semibold">Ce document justifie :</legend>
                  <div className="flex flex-wrap gap-3 text-sm">
                    {sensitiveDefs.map((d) => (
                      <label key={d.key} className="flex items-center gap-1.5"><input type="checkbox" name="justifies" value={d.key} className="h-4 w-4 accent-[var(--accent)]" /> {d.label_fr}</label>
                    ))}
                  </div>
                </fieldset>
              )}
              <p className="text-xs text-text-3 sm:col-span-2">Fichiers vérifiés sur leur contenu, images ré-encodées sans métadonnées, PDF avec contenu actif refusés. Stockage privé : l&apos;acheteur connecté télécharge par un lien temporaire.</p>
              <Button type="submit" variant="secondary" className="sm:col-span-2">Ajouter le document</Button>
            </form>
          )}
        </Card>

        <Card id="questions">
          <h2 className="mb-2 font-bold">Réponses ajoutées à la fiche</h2>
          {qa.length === 0 ? <p className="text-sm text-text-3">Aucune pour l&apos;instant.</p> : (
            <ul className="mb-3 flex flex-col gap-2 text-sm">{qa.map((x, i) => <li key={i} className="rounded-lg bg-bg-1 p-2"><strong>{x.q}</strong><br />{x.a}</li>)}</ul>
          )}
          <form action={addSpecQaAction} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="id" value={lot.id} />
            <Field label="Question" htmlFor="qaq"><Input id="qaq" name="q" placeholder="Pouvez-vous fournir un certificat 3.1 ?" required /></Field>
            <Field label="Réponse" htmlFor="qaa"><Input id="qaa" name="a" required /></Field>
            <Button type="submit" variant="secondary" className="sm:col-span-2">Ajouter à la fiche</Button>
          </form>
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
              <form action={lotStatusAction} className="flex flex-col gap-2">
                <input type="hidden" name="id" value={lot.id} />
                <input type="hidden" name="to" value="publie" />
                <HazardFields questions={hazardQuestionsFor(refs, lot.material)} />
                {lot.source_lot_id && (
                  <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" name="available_confirm" value="1" required className="mt-1" />
                    <span>{lot.available_from ? `Je confirme que cette matière sera disponible le ${new Date(lot.available_from).toLocaleDateString("fr-FR")}.` : "Je confirme que cette matière est disponible à la date de mise en ligne."}</span>
                  </label>
                )}
                <Button className="w-full" disabled={!!republishing && (!republishing.photos || !republishing.quantity || !republishing.price || !republishing.documents)}>{lot.status === "expire" ? "Republier" : "Publier"}</Button>
              </form>
            )}
            {lot.status !== "brouillon" && (
              <Link href={`/app/vendre/lots/${lot.id}/remettre`} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line px-4 font-semibold hover:bg-bg-3">
                <CopyPlus aria-hidden className="h-4 w-4" /> Remettre en vente
              </Link>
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
