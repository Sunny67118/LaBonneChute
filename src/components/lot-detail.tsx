/** Fiche lot (un composant pour /catalogue/[id] et /app/acheter/catalogue/[id]). */
import { nowMs } from "@/lib/time";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BadgeCheck, Leaf, Lock, MapPin, MessageCircleQuestion, Ruler, Star, Truck, Warehouse } from "lucide-react";
import type { Ctx } from "@/server/auth";
import { getDb } from "@/server/db";
import { getEntitlements } from "@/server/entitlements";
import { deliveryQuote } from "@/server/transactions";
import { isStripeEnabled } from "@/server/stripe";
import { searchCatalog, type LotRow } from "@/server/lots";
import { computeFees } from "@/lib/pricing";
import { blurCoordinate, haversineKm } from "@/lib/geo";
import { Alert, Badge, Button, ButtonLink, Card, Flash, MaterialDot, Section } from "@/components/ui";
import { LotPhotos } from "@/components/lot-photos";
import { MessageThread } from "@/components/message-thread";
import { LotStatusBadge } from "@/components/status-badges";
import { LotCard } from "@/components/lot-card";
import { LotsMap } from "@/components/lots-map";
import { FavoriteButton } from "@/components/favorite-button";
import { conditionLabel, dateFr, eur, materialLabel, num, weight } from "@/lib/format";
import { buyAction } from "@/app/actions/transactions";
import { isPurchasable } from "@/lib/republish";
import { ProfileLink } from "./profile/profile-link";
import { SpecSheet } from "./specs/spec-sheet";
import { loadSpecRefs } from "@/server/specs";
import { listLotDocuments } from "@/server/lot-documents";
import { compatibility, defsFor, type ProvenanceMap, type RequirementCriteria, type Specs } from "@/lib/specs";

type Row = LotRow & { seller_name: string; city: string | null; verified: boolean; plan: "essentiel" | "volume" | "connecte"; subscription_status: string; rating: number | null; ratings: number; sales: number; factor: string | null; favorite: boolean };

export async function LotDetail({ id, ctx, sp, basePath }: { id: string; ctx: Ctx | null; sp: Record<string, string | undefined>; basePath: string }) {
  const db = await getDb();
  const org = ctx?.org ?? null;
  const lot = await db.one<Row>(
    `select l.*, o.name as seller_name, o.city, (o.verification_status = 'verified') as verified, o.plan, o.subscription_status,
      (select avg(score)::float from ratings r where r.rated_org_id = o.id) as rating,
      (select count(*)::int from ratings r where r.rated_org_id = o.id) as ratings,
      (select count(*)::int from transactions t where t.seller_org_id = o.id and t.status = 'libere') as sales,
      (select ef.factor_kgco2e_per_t from emission_factors ef where ef.material = l.material) as factor,
      ($2::uuid is not null and exists (select 1 from favorites f where f.lot_id = l.id and f.organization_id = $2::uuid)) as favorite
     from lots l join organizations o on o.id = l.seller_org_id where l.id = $1 and l.status <> 'brouillon'`,
    [id, org?.id ?? null],
  );
  if (!lot) notFound();
  const isOwner = org?.id === lot.seller_org_id;
  const sellerEnt = await getEntitlements(lot.seller_org_id);
  const fees = computeFees(Number(lot.total_price_cents), sellerEnt);
  const distance = org?.lat != null && lot.lat != null ? haversineKm(org.lat, org.lng!, lot.lat, lot.lng!) : null;
  const quote = org?.can_buy && !isOwner && lot.status === "publie" ? await deliveryQuote(lot.id, org.id) : null;
  const myTx = org ? await db.one<{ id: string }>("select id from transactions where lot_id = $1 and buyer_org_id = $2 and status <> 'annule'", [id, org.id]) : null;
  const reviews = await db.query<{ score: number; comment: string | null; created_at: string }>("select score, comment, created_at from ratings where rated_org_id = $1 and comment is not null order by created_at desc limit 3", [lot.seller_org_id]);
  const similar = (
    await searchCatalog(org?.lat != null ? { lat: org.lat, lng: org.lng! } : null, { material: lot.material }, org?.id, { favoritesOf: org?.id })
  ).filter((l) => l.id !== lot.id).slice(0, 3);
  const tonnes = Number(lot.estimated_weight_kg) / 1000;
  const co2 = lot.factor == null ? null : tonnes * Number(lot.factor);
  const minSlot = new Date(nowMs() + 86400_000).toISOString().slice(0, 16);
  const back = `${basePath}/${lot.id}`;
  // Dépôt prévisionnel (remise en vente programmée) : visible mais non achetable avant la date annoncée.
  const availableFrom = (lot as { available_from?: string | null }).available_from ?? null;
  const notYet = !isPurchasable({ status: "publie", available_from: availableFrom });
  const canBuyHere = !myTx && lot.status === "publie" && !notYet && ctx && !isOwner && org?.can_buy;
  const refs = await loadSpecRefs();
  const famDefs = defsFor(refs.defs, lot.material, lot.condition);
  const docs = await listLotDocuments(lot.id, { isOwner, loggedIn: Boolean(ctx) });
  const reqs = org?.can_buy && !isOwner
    ? await db.query<{ name: string; material: string; criteria: RequirementCriteria }>("select name, material, criteria from buyer_requirements where organization_id = $1 and active and material = $2 order by updated_at desc limit 5", [org.id, lot.material])
    : [];
  const lotSpecs = (lot.specs ?? {}) as Specs;
  const compatRes = reqs.map((r) => ({ name: r.name, result: compatibility(famDefs, r, { material: lot.material, specs: lotSpecs, grade: lot.grade, spec_certified: lot.spec_certified, completeness: lot.completeness, estimated_weight_kg: lot.estimated_weight_kg }) }));
  // Le cahier des charges le plus favorable est affiché (conforme > à vérifier > non conforme).
  const rank = { conforme: 0, a_verifier: 1, non_conforme: 2 } as const;
  const bestCompat = compatRes.sort((a, b) => rank[a.result.verdict] - rank[b.result.verdict])[0] ?? null;

  return (
    <div className="flex flex-col gap-8">
      <Flash sp={sp} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-5">
          <div className="rise flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <MaterialDot material={lot.material} label={materialLabel(lot.material)} />
              <LotStatusBadge status={lot.status} />
              <span className="tabular text-xs text-text-3">Réf. {lot.reference}</span>
            </div>
            <h1 className="font-display text-3xl font-bold sm:text-4xl">{lot.title}</h1>
          </div>
          <div className="relative">
            <LotPhotos lotId={lot.id} material={lot.material} form={lot.form} />
            {org?.can_buy && !isOwner && <FavoriteButton lotId={lot.id} initial={lot.favorite} className="absolute right-3 top-3" />}
          </div>

          <Card>
            <h2 className="mb-4 font-display text-lg font-semibold">En bref</h2>
            <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
              {[
                ["Matière", materialLabel(lot.material)],
                ["Nuance / essence", lot.spec_designation ?? lot.grade ?? "—"],
                ["Forme", lot.form ?? "—"],
                ["Dimensions", lot.dimensions ?? "—"],
                ["État", conditionLabel(lot.condition)],
                ["Poids estimé", `${weight(lot.estimated_weight_kg)} — la pesée à la réception fait foi`],
                ["Conditionnement", lot.packaging ?? "—"],
                ["Publié le", dateFr(lot.published_at)],
              ].map(([k, v]) => (
                <div key={k} className="flex flex-col border-b border-line/60 pb-2">
                  <dt className="text-xs uppercase tracking-wide text-text-3">{k}</dt>
                  <dd className="tabular">{v}</dd>
                </div>
              ))}
            </dl>
            {lot.description && <p className="mt-4 whitespace-pre-line text-sm text-text-2">{lot.description}</p>}
          </Card>

          <Card id="fiche-technique">
            <h2 className="mb-3 font-display text-lg font-semibold">Fiche technique</h2>
            <SpecSheet
              defs={famDefs}
              specs={lotSpecs}
              provenance={(lot.spec_provenance ?? {}) as ProvenanceMap}
              score={lot.completeness ?? 0}
              label={lot.spec_label ?? "base"}
              version={lot.spec_version}
              limited={lot.material === "autre"}
              docs={docs}
              qa={((lot as unknown as { spec_qa: { q: string; a: string }[] }).spec_qa ?? [])}
              compat={bestCompat}
              pdfUrl={`/api/lots/${lot.id}/fiche`}
            />
            {org?.can_buy && !isOwner && reqs.length === 0 && (
              <p className="mt-3 text-xs text-text-2">
                Décrivez votre besoin (nuances, épaisseurs, exclusions…) dans un <Link className="font-semibold text-accent underline" href="/app/acheter/besoins">cahier des charges</Link> : chaque lot affichera sa compatibilité.
              </p>
            )}
          </Card>

          <div className="grid gap-4 md:grid-cols-[1.4fr_1fr]">
            <Card className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold">Localisation</h2>
                {distance != null && (
                  <span className="tabular inline-flex items-center gap-1 rounded-full bg-accent/12 px-2.5 py-1 text-sm font-semibold text-accent">
                    <Ruler className="h-4 w-4" aria-hidden /> {num(distance, 0)} km
                  </span>
                )}
              </div>
              {lot.lat != null && lot.lng != null && (
                <LotsMap
                  height={240}
                  zoom={10}
                  points={[
                    { id: lot.id, lat: blurCoordinate(lot.lat), lng: blurCoordinate(lot.lng), label: `${lot.city ?? "Vendeur"} (zone approximative)`, material: lot.material },
                    ...(org?.lat != null && org.lng != null && !isOwner ? [{ id: "me", lat: org.lat, lng: org.lng, label: "Votre atelier", color: "var(--accent)" }] : []),
                  ]}
                  route={org?.lat != null && org.lng != null && !isOwner ? [[blurCoordinate(lot.lat), blurCoordinate(lot.lng)], [org.lat, org.lng!]] : undefined}
                />
              )}
              <p className="flex items-center gap-1.5 text-xs text-text-2">
                <MapPin className="h-3.5 w-3.5" aria-hidden /> {lot.city ?? "Alsace"} — adresse exacte communiquée après paiement.
              </p>
            </Card>
            <Card className="flex flex-col gap-2">
              <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
                <Leaf className="h-5 w-5 text-success" aria-hidden /> Impact estimé
              </h2>
              <p className="tabular font-display text-3xl font-bold text-success">{num(tonnes, 2)} t</p>
              <p className="text-sm text-text-2">de matière vierge évitée si ce lot remplace un achat neuf.</p>
              <p className="text-sm">{co2 == null ? <span className="text-text-2">CO2 non calculé : aucun facteur d&apos;émission sourcé pour cette matière.</span> : <><strong className="tabular">{num(co2)} kg CO2e</strong> évités (hors transport)</>}</p>
              <Link href="/legal/methodologie" className="mt-auto text-xs font-semibold text-accent">Méthodologie</Link>
            </Card>
          </div>

          <Card className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Warehouse className="h-5 w-5 text-text-2" aria-hidden />
              <h2 className="font-display text-lg font-semibold">Le vendeur</h2>
              <ProfileLink orgId={lot.seller_org_id} name={lot.seller_name} />
              {lot.verified ? (
                <Badge tone="info"><BadgeCheck className="h-3.5 w-3.5" aria-hidden /> Vérifié</Badge>
              ) : (
                <Badge>Vérification en cours</Badge>
              )}
            </div>
            <p className="tabular text-sm text-text-2">
              {lot.city ?? "Alsace"} · {lot.sales} vente(s) ·{" "}
              {lot.rating ? (
                <span className="inline-flex items-center gap-1"><Star className="h-3.5 w-3.5 fill-warning text-warning" aria-hidden /> {num(lot.rating, 1)} ({lot.ratings} avis)</span>
              ) : (
                "pas encore d'avis"
              )}
            </p>
            {reviews.length > 0 && (
              <ul className="grid gap-2 sm:grid-cols-3">
                {reviews.map((r, i) => (
                  <li key={i} className="rounded-[12px] border border-line bg-bg-1 p-3 text-sm">
                    <p className="flex gap-0.5 text-warning" role="img" aria-label={`${r.score} sur 5`}>{Array.from({ length: 5 }, (_, k) => <Star key={k} aria-hidden className="h-3.5 w-3.5" fill={k < r.score ? "currentColor" : "none"} />)}</p>
                    <p className="mt-1 text-text-2">« {r.comment} »</p>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-text-3">Adresse exacte, SIRET et coordonnées communiqués après paiement.</p>
          </Card>

          {org && !isOwner && org.can_buy && (
            <Card id="question">
              <h2 className="mb-3 flex items-center gap-2 font-display text-lg font-semibold">
                <MessageCircleQuestion className="h-5 w-5 text-accent" aria-hidden /> Poser une question au vendeur
              </h2>
              <MessageThread lotId={lot.id} buyerOrgId={org.id} viewerOrgId={org.id} back={back} />
            </Card>
          )}
        </div>

        {/* Colonne d'achat collante */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <Card className="edge flex flex-col gap-4">
            <div>
              <p className="tabular font-display text-4xl font-bold">{eur(lot.total_price_cents)}</p>
              <p className="tabular text-sm text-text-2">{eur(lot.price_per_t_cents, { decimals: false })} / t · {weight(lot.estimated_weight_kg)}</p>
            </div>
            <dl className="tabular grid grid-cols-[1fr_auto] gap-y-1.5 rounded-[12px] bg-bg-1 p-3 text-sm">
              <dt className="text-text-2">Prix affiché</dt>
              <dd>{eur(fees.lotPriceCents)}</dd>
              <dt className="text-text-2">+ Frais de service acheteur ({Math.round(sellerEnt.buyerFeeRate * 100)} %)</dt>
              <dd>{eur(fees.buyerFeeCents)}</dd>
              <dt className="border-t border-line pt-1.5 font-semibold">= Total acheteur</dt>
              <dd className="border-t border-line pt-1.5 font-bold">{eur(fees.buyerTotalCents)}</dd>
            </dl>
            {isOwner && (
              <p className="tabular rounded-[12px] border border-line p-3 text-sm">
                Votre net vendeur : <strong>{eur(fees.sellerNetCents)}</strong> (commission vendeur {Math.round(sellerEnt.sellerCommissionRate * 100)} %, formule actuelle).
                <span className="block text-xs text-text-3">Les frais de service acheteur sont payés par l&apos;acheteur, quelle que soit votre formule.</span>
              </p>
            )}
            <p className="flex items-start gap-2 text-xs text-text-2">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" aria-hidden /> Paiement retenu jusqu&apos;à votre réception : le vendeur n&apos;est payé qu&apos;après votre pesée.
            </p>
            {myTx ? (
              <ButtonLink href={`/app/acheter/achats/${myTx.id}`}>Voir mon achat</ButtonLink>
            ) : lot.status !== "publie" ? (
              <Alert>Ce lot n&apos;est plus disponible.</Alert>
            ) : !ctx ? (
              <ButtonLink href={`/connexion?next=${encodeURIComponent(back)}`}>Se connecter pour acheter</ButtonLink>
            ) : isOwner ? (
              <ButtonLink href={`/app/vendre/lots/${lot.id}`} variant="secondary">C&apos;est votre lot — gérer</ButtonLink>
            ) : !org?.can_buy ? (
              <Alert>Activez l&apos;achat depuis votre espace pour acheter ce lot.</Alert>
            ) : null}
            {notYet && lot.status === "publie" && (
              <Alert tone="info">Disponible à partir du <strong>{new Date(availableFrom!).toLocaleDateString("fr-FR")}</strong> : ce lot pourra être acheté à cette date. Ajoutez-le à vos favoris pour être prévenu.</Alert>
            )}
            {canBuyHere && (
              <form action={buyAction} className="flex flex-col gap-3">
                <input type="hidden" name="lot_id" value={lot.id} />
                <fieldset className="flex flex-col gap-2">
                  <legend className="mb-1 text-sm font-semibold">Logistique</legend>
                  <label className="flex cursor-pointer items-start gap-3 rounded-[12px] border border-line p-3 has-[:checked]:border-accent has-[:checked]:bg-accent/8">
                    <input type="radio" name="logistics" value="enlevement" defaultChecked className="mt-1 h-5 w-5 accent-[var(--accent)]" />
                    <span className="text-sm"><strong className="flex items-center gap-1.5"><Warehouse className="h-4 w-4" aria-hidden /> Enlèvement</strong> gratuit, avec votre véhicule</span>
                  </label>
                  <label className="flex cursor-pointer items-start gap-3 rounded-[12px] border border-line p-3 has-[:checked]:border-accent has-[:checked]:bg-accent/8 has-[:disabled]:opacity-50">
                    <input type="radio" name="logistics" value="livraison" className="mt-1 h-5 w-5 accent-[var(--accent)]" disabled={!quote} />
                    <span className="text-sm"><strong className="flex items-center gap-1.5"><Truck className="h-4 w-4" aria-hidden /> Livraison</strong> {quote ? <span className="tabular">{eur(quote.costCents)} — {quote.carrierName}, prix transporteur sans marge</span> : "adresse de livraison inconnue"}</span>
                  </label>
                </fieldset>
                <label className="flex flex-col gap-1.5 text-sm font-semibold" htmlFor="slot">
                  Créneau d&apos;enlèvement proposé
                  <input id="slot" name="pickup_slot" type="datetime-local" min={minSlot} defaultValue={minSlot} className="min-h-11 rounded-[12px] border border-line bg-bg-1 px-3 text-base font-normal" />
                </label>
                <Button type="submit" className="min-h-12 text-base">{isStripeEnabled() ? "Acheter — paiement sécurisé" : "Acheter (paiement simulé)"}</Button>
                {!isStripeEnabled() && <p className="text-xs text-warning">Mode démonstration : aucun paiement réel.</p>}
              </form>
            )}
          </Card>
        </aside>
      </div>

      {similar.length > 0 && (
        <Section title="Lots similaires">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {similar.map((l) => (
              <LotCard key={l.id} href={`${basePath}/${l.id}`} canFavorite={Boolean(org?.can_buy)} lot={{ ...l, distance: ctx && l.distance_km != null ? Math.round(l.distance_km) : null, verified: l.seller_verified, newMidEurT: l.new_mid }} />
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}
