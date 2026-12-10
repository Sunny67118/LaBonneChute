import Link from "next/link";
import clsx from "clsx";
import { CheckCircle2, Circle, TriangleAlert } from "lucide-react";
import { Button, Card, Input } from "@/components/ui";
import { eur, weight } from "@/lib/format";
import { CHECK_LABELS, pendingChecks, type RepublishCheck, type RepublishChecks } from "@/lib/republish";
import { confirmCheckAction } from "@/app/actions/republish";

export interface PriceRefs {
  lastSoldPerTonneCents: number | null;
  lastSoldAt: string | null;
  suggestedPerTonneCents: number | null;
  historyAvgPerTonneCents: number | null;
  historyCount: number;
  referenceDeltaPct: number | null;
  sellerNetCents: number;
  sellerCommissionRate: number;
}

function Row({ done, title, children }: { done: boolean; title: string; children: React.ReactNode }) {
  return (
    <li className={clsx("flex gap-3 rounded-lg border p-3", done ? "border-success/40 bg-success/5" : "border-line")}>
      {done ? <CheckCircle2 aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-success" /> : <Circle aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-text-3" />}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="font-semibold">
          {title} <span className="sr-only">{done ? "(confirmé)" : "(à confirmer)"}</span>
        </p>
        {children}
      </div>
    </li>
  );
}

/**
 * « À confirmer avant de publier » (chantier M4) : photos, quantité, prix, documents. Chaque point passe au vert
 * une fois validé ; la publication reste refusée côté serveur tant qu'un point manque.
 */
export function RepublishChecklist({
  lot,
  checks,
  copiedPhotos,
  pendingDocs,
  price,
}: {
  lot: { id: string; estimated_weight_kg: string; price_per_t_cents: string; total_price_cents: string; available_from: string | null };
  checks: RepublishChecks;
  copiedPhotos: number;
  pendingDocs: number;
  price: PriceRefs;
}) {
  const pending = pendingChecks(checks);
  const prev = checks.previous ?? {};
  const hidden = (check: RepublishCheck) => (
    <>
      <input type="hidden" name="id" value={lot.id} />
      <input type="hidden" name="check" value={check} />
    </>
  );
  const ref = (label: string, cents: number | null, extra?: string) =>
    cents != null && (
      <li>
        {label} : <strong className="tabular">{eur(cents, { decimals: false })}/t</strong>
        {extra && <span className="text-text-3"> {extra}</span>}
      </li>
    );
  return (
    <Card id="a-confirmer" className="flex flex-col gap-3">
      <div>
        <h2 className="font-display text-lg font-semibold">À confirmer avant de publier</h2>
        <p className="text-sm text-text-2">
          Repris du lot {prev.source_reference ?? "précédent"} : fiche technique, description, conditionnement, adresse et conditions d&apos;enlèvement.
          {pending.length ? ` Il reste ${pending.length} point(s) à confirmer.` : " Tout est confirmé : renouvelez la déclaration et publiez."}
        </p>
      </div>
      {checks.spec_drift?.length ? (
        <p className="flex gap-2 rounded-lg bg-warning/10 p-2 text-sm">
          <TriangleAlert aria-hidden className="h-4 w-4 shrink-0 text-warning" />
          <span>
            Valeurs non reprises (les référentiels ont changé) : {checks.spec_drift.map((d) => d.message).join(" ; ")}. <Link className="underline" href={`/app/vendre/lots/${lot.id}#fiche`}>Compléter la fiche</Link>
          </span>
        </p>
      ) : null}
      <ol className="flex flex-col gap-2">
        <Row done={checks.photos} title={CHECK_LABELS.photos}>
          {copiedPhotos > 0 ? (
            <>
              <p className="text-sm text-text-2">{copiedPhotos} photo(s) viennent de votre lot précédent. Ajoutez au moins une photo récente si l&apos;aspect a changé.</p>
              <div className="flex flex-wrap gap-2">
                <form action={confirmCheckAction}>{hidden("photos")}<input type="hidden" name="mode" value="keep" /><Button variant="secondary">Garder ces photos</Button></form>
                <form action={confirmCheckAction}>{hidden("photos")}<input type="hidden" name="mode" value="drop" /><Button variant="ghost">Les retirer</Button></form>
                <a href="#photos" className="inline-flex items-center rounded-lg px-3 text-sm font-medium underline">Ajouter une photo récente</a>
              </div>
            </>
          ) : (
            !checks.photos && <p className="text-sm text-text-2">Ajoutez au moins une photo de ce lot (section « Gérer les photos »).</p>
          )}
        </Row>
        <Row done={checks.quantity} title={CHECK_LABELS.quantity}>
          <form action={confirmCheckAction} className="flex flex-wrap items-end gap-2">
            {hidden("quantity")}
            <label className="flex flex-col text-sm">
              Poids estimé de ce lot (kg)
              <Input name="weight_kg" type="number" inputMode="decimal" min={1} step="any" required defaultValue={checks.quantity ? Number(lot.estimated_weight_kg) : ""} placeholder={prev.weight_kg ? `précédent : ${prev.weight_kg}` : ""} className="w-40" />
            </label>
            {prev.weight_kg != null && <span className="pb-2 text-xs text-text-3">Précédente valeur : {weight(prev.weight_kg)}. Le poids réel n&apos;est jamais repris.</span>}
            <Button variant="secondary">Confirmer</Button>
          </form>
        </Row>
        <Row done={checks.price} title={CHECK_LABELS.price}>
          <ul className="text-sm">
            {ref("Prix du lot précédent", prev.price_per_t_cents ?? null)}
            {ref("Dernier lot vendu de cette série", price.lastSoldPerTonneCents)}
            {ref("Prix suggéré aujourd'hui", price.suggestedPerTonneCents)}
            {ref("Vos ventes de cette matière (12 mois)", price.historyAvgPerTonneCents, `moyenne sur ${price.historyCount} vente(s)`)}
          </ul>
          {price.referenceDeltaPct != null && Math.abs(price.referenceDeltaPct) >= 10 && (
            <p className="flex gap-2 text-sm text-warning">
              <TriangleAlert aria-hidden className="h-4 w-4 shrink-0" /> Le prix de référence a changé de {price.referenceDeltaPct > 0 ? "+" : ""}{price.referenceDeltaPct} % depuis votre lot précédent.
            </p>
          )}
          <form action={confirmCheckAction} className="flex flex-wrap items-end gap-2">
            {hidden("price")}
            <label className="flex flex-col text-sm">
              Prix (€/t)
              <Input name="price_per_t_eur" type="number" inputMode="decimal" min={0} step="any" required defaultValue={Number(lot.price_per_t_cents) / 100} className="w-32" />
            </label>
            <Button variant="secondary">Confirmer</Button>
          </form>
          <p className="text-xs text-text-3">
            Prix total actuel {eur(lot.total_price_cents, { decimals: false })} ; vous recevrez {eur(price.sellerNetCents, { decimals: false })} nets
            {price.sellerCommissionRate > 0 ? ` (commission de votre formule actuelle : ${Math.round(price.sellerCommissionRate * 100)} %)` : " (aucune commission avec votre formule actuelle)"}.
          </p>
        </Row>
        <Row done={checks.documents} title={CHECK_LABELS.documents}>
          {pendingDocs > 0 ? (
            <p className="text-sm text-text-2">
              {pendingDocs} document(s) du lot précédent : un certificat ne vaut pas automatiquement pour un nouveau lot. Tant qu&apos;il n&apos;est pas confirmé, il reste invisible pour l&apos;acheteur et la provenance « Certificat joint » est ramenée à « Déclaré ». <a className="underline" href="#documents">Confirmer ou retirer</a>
            </p>
          ) : (
            <p className="text-sm text-text-2">Aucun document en attente.</p>
          )}
        </Row>
      </ol>
      {lot.available_from && <p className="text-sm">Mise en vente programmée : <strong>disponible à partir du {new Date(lot.available_from).toLocaleDateString("fr-FR")}</strong> (visible, non achetable avant cette date).</p>}
    </Card>
  );
}
