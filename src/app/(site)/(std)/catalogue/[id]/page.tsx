import Link from "next/link";
import { notFound } from "next/navigation";
import { getCtx } from "@/server/auth";
import { getDb } from "@/server/db";
import { getFeeRates } from "@/server/settings";
import { deliveryQuote } from "@/server/transactions";
import { isStripeEnabled } from "@/server/stripe";
import { computeFees } from "@/lib/pricing";
import { effectivePlan } from "@/lib/entitlements";
import { haversineKm } from "@/lib/geo";
import { Alert, Badge, Button, ButtonLink, Card, Field, Flash, Input, PageHeader } from "@/components/ui";
import { LotPhotos } from "@/components/lot-photos";
import { MessageThread } from "@/components/message-thread";
import { LotStatusBadge } from "@/components/status-badges";
import { conditionLabel, dateFr, eur, materialLabel, num, weight } from "@/lib/format";
import { buyAction } from "@/app/actions/transactions";
import type { LotRow } from "@/server/lots";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await getCtx();
  const db = await getDb();
  const lot = await db.one<LotRow & { city: string | null; verified: boolean; plan: "essentiel" | "volume" | "connecte"; subscription_status: string; rating: number | null; ratings: number; sales: number }>(
    `select l.*, o.city, (o.verification_status = 'verified') as verified, o.plan, o.subscription_status,
      (select avg(score)::float from ratings r where r.rated_org_id = o.id) as rating,
      (select count(*)::int from ratings r where r.rated_org_id = o.id) as ratings,
      (select count(*)::int from transactions t where t.seller_org_id = o.id and t.status = 'libere') as sales
     from lots l join organizations o on o.id = l.seller_org_id where l.id = $1 and l.status <> 'brouillon'`,
    [id],
  );
  if (!lot) notFound();
  const org = ctx?.org;
  const isOwner = org?.id === lot.seller_org_id;
  const fees = computeFees(Number(lot.total_price_cents), await getFeeRates(effectivePlan({ plan: lot.plan, subscription_status: lot.subscription_status })));
  const distance = org?.lat != null && lot.lat != null ? haversineKm(org.lat, org.lng!, lot.lat, lot.lng!) : null;
  const quote = org?.can_buy && !isOwner && lot.status === "publie" ? await deliveryQuote(lot.id, org.id) : null;
  const myTx = org ? await db.one<{ id: string }>("select id from transactions where lot_id = $1 and buyer_org_id = $2 and status <> 'annule'", [id, org.id]) : null;
  const minSlot = tomorrowSlot();
  return (
    <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
      <div className="flex flex-col gap-4">
        <PageHeader title={lot.title} subtitle={<>Réf. {lot.reference} — <LotStatusBadge status={lot.status} /></>} />
        <Flash sp={sp} />
        <LotPhotos lotId={lot.id} material={lot.material} />
        <Card>
          <h2 className="mb-3 font-bold">Fiche descriptive standard</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
            <dt className="text-muted">Matière</dt><dd>{materialLabel(lot.material)}</dd>
            <dt className="text-muted">Nuance / essence</dt><dd>{lot.grade ?? "—"}</dd>
            <dt className="text-muted">Forme</dt><dd>{lot.form ?? "—"}</dd>
            <dt className="text-muted">Dimensions</dt><dd>{lot.dimensions ?? "—"}</dd>
            <dt className="text-muted">État</dt><dd>{conditionLabel(lot.condition)}</dd>
            <dt className="text-muted">Poids estimé</dt><dd>{weight(lot.estimated_weight_kg)} <span className="text-muted">(la pesée à la réception fait foi)</span></dd>
            <dt className="text-muted">Conditionnement</dt><dd>{lot.packaging ?? "—"}</dd>
            <dt className="text-muted">Localisation</dt><dd>{lot.city ?? "Alsace"} {distance != null && <Badge tone="green">📍 {num(distance, 0)} km de chez vous</Badge>} <span className="text-muted">— adresse exacte après paiement</span></dd>
            <dt className="text-muted">Publié le</dt><dd>{dateFr(lot.published_at)}</dd>
          </dl>
          {lot.description && <p className="mt-3 whitespace-pre-line text-sm">{lot.description}</p>}
        </Card>
        {org && !isOwner && org.can_buy && (
          <Card>
            <h2 className="mb-3 font-bold">Une question au vendeur ?</h2>
            <MessageThread lotId={lot.id} buyerOrgId={org.id} viewerOrgId={org.id} back={`/catalogue/${lot.id}`} />
          </Card>
        )}
      </div>
      <aside className="flex flex-col gap-4">
        <Card>
          <p className="text-3xl font-extrabold">{eur(lot.total_price_cents)}</p>
          <p className="text-sm text-muted">{eur(lot.price_per_t_cents, { decimals: false })} / t — prix vendeur</p>
          <dl className="mt-3 grid grid-cols-[1fr_auto] gap-1 text-sm">
            <dt>Prix du lot</dt><dd>{eur(fees.lotPriceCents)}</dd>
            <dt>Frais de service (6 %)</dt><dd>{eur(fees.buyerFeeCents)}</dd>
            <dt className="font-bold">Total à payer</dt><dd className="font-bold">{eur(fees.buyerTotalCents)}</dd>
          </dl>
          <p className="mt-2 text-xs text-muted">Paiement sécurisé : fonds retenus jusqu&apos;à votre confirmation de réception.</p>
        </Card>
        <Card>
          <p className="font-semibold">Vendeur {lot.verified ? <Badge tone="green">✓ vérifié</Badge> : <Badge>en cours de vérification</Badge>}</p>
          <p className="mt-1 text-sm text-muted">{lot.city} — {lot.sales} vente(s) — {lot.rating ? `★ ${num(lot.rating, 1)} (${lot.ratings} avis)` : "pas encore d'avis"}</p>
          <p className="mt-1 text-xs text-muted">Nom et coordonnées communiqués après paiement.</p>
        </Card>
        {myTx ? (
          <ButtonLink href={`/app/acheter/achats/${myTx.id}`}>Voir mon achat</ButtonLink>
        ) : lot.status !== "publie" ? (
          <Alert>Ce lot n&apos;est plus disponible.</Alert>
        ) : !ctx ? (
          <ButtonLink href={`/connexion?next=/catalogue/${lot.id}`}>Se connecter pour acheter</ButtonLink>
        ) : isOwner ? (
          <ButtonLink href={`/app/vendre/lots/${lot.id}`} variant="secondary">C&apos;est votre lot — gérer</ButtonLink>
        ) : !org?.can_buy ? (
          <Alert>Activez le profil acheteur dans <Link className="underline" href="/app/compte">Paramètres</Link> pour acheter.</Alert>
        ) : (
          <Card>
            <h2 className="mb-3 font-bold">Acheter ce lot</h2>
            <form action={buyAction} className="flex flex-col gap-3">
              <input type="hidden" name="lot_id" value={lot.id} />
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-1 text-sm font-semibold">Logistique</legend>
                <label className="flex items-start gap-2 rounded-lg border border-border p-3"><input type="radio" name="logistics" value="enlevement" defaultChecked className="mt-1 h-5 w-5" /><span><strong>Enlèvement direct</strong> — gratuit, vous venez avec votre véhicule</span></label>
                <label className="flex items-start gap-2 rounded-lg border border-border p-3"><input type="radio" name="logistics" value="livraison" className="mt-1 h-5 w-5" disabled={!quote} /><span><strong>Livraison</strong> — {quote ? `${eur(quote.costCents)} (${quote.carrierName}, prix transporteur sans marge)` : "adresse de livraison inconnue"}</span></label>
              </fieldset>
              <Field label="Créneau d'enlèvement proposé" htmlFor="slot" hint="Le vendeur le confirme dans l'application."><Input id="slot" name="pickup_slot" type="datetime-local" min={minSlot} defaultValue={minSlot} /></Field>
              <Button type="submit">{isStripeEnabled() ? "Payer en ligne (sécurisé)" : "Acheter (paiement simulé)"}</Button>
              {!isStripeEnabled() && <p className="text-xs text-orange">Mode démonstration : aucun paiement réel ne sera effectué.</p>}
            </form>
          </Card>
        )}
      </aside>
    </div>
  );
}


/** Créneau minimal d'enlèvement : demain (calculé côté serveur à chaque requête). */
function tomorrowSlot(): string {
  return new Date(Date.now() + 86400_000).toISOString().slice(0, 16);
}
