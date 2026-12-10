import Link from "next/link";
import { notFound } from "next/navigation";
import { CopyPlus } from "lucide-react";
import { requireOrg } from "@/server/auth";
import { getDb } from "@/server/db";
import { soldCount } from "@/server/republish";
import { Alert, Button, Card, Flash, PageHeader, Select } from "@/components/ui";
import { LotStatusBadge } from "@/components/status-badges";
import { eur, materialLabel, weight } from "@/lib/format";
import type { LotRow } from "@/server/lots";
import { reminderAction, republishAction } from "@/app/actions/republish";
import { nowMs } from "@/lib/time";

export const metadata = { title: "Remettre en vente" };

const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

/** Assistant « Remettre en vente » (chantier M1) : ce qui est repris, ce qui sera à confirmer, options. */
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await requireOrg();
  const db = await getDb();
  const lot = await db.one<LotRow>("select * from lots where id = $1 and seller_org_id = $2", [id, ctx.org.id]);
  if (!lot) notFound();
  const [photos, docs, sold, reminder] = await Promise.all([
    db.one<{ n: number }>("select count(*)::int n from lot_photos where lot_id = $1", [id]),
    db.one<{ n: number }>("select count(*)::int n from lot_documents where lot_id = $1", [id]),
    soldCount(id, db),
    db.one<{ weekday: number }>("select weekday from republish_reminders where organization_id = $1 and source_lot_id = $2 and active", [ctx.org.id, id]),
  ]);
  const online = ["publie", "reserve"].includes(lot.status);
  const tomorrow = new Date(nowMs() + 86400_000).toISOString().slice(0, 10);
  const max = new Date(nowMs() + 90 * 86400_000).toISOString().slice(0, 10);
  const filled = Object.keys(lot.specs ?? {}).length;
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <PageHeader eyebrow="Vendre" title="Remettre en vente" subtitle={<>{lot.title} — Réf. {lot.reference} — <LotStatusBadge status={lot.status} /></>} />
      <Flash sp={sp} />
      {online && <Alert>Ce lot est toujours {lot.status === "reserve" ? "réservé" : "disponible"}. Continuez seulement si vous avez <strong>un lot supplémentaire</strong> (vous saisirez sa nouvelle quantité).</Alert>}
      <Card className="flex flex-col gap-3">
        <h2 className="font-display text-lg font-semibold">Ce qui est repris</h2>
        <ul className="grid gap-1 text-sm sm:grid-cols-2">
          <li>{materialLabel(lot.material)}{lot.grade ? ` — ${lot.grade}` : ""}</li>
          <li>Fiche technique : {filled} champ(s), revalidée(s) avec les référentiels actuels</li>
          <li>Description, conditionnement, adresse d&apos;enlèvement</li>
          <li>{sold > 0 ? `Série déjà vendue ${sold} fois` : "Première remise en vente"}</li>
        </ul>
        <h2 className="font-display text-lg font-semibold">À confirmer ensuite (moins de 30 secondes)</h2>
        <ul className="text-sm text-text-2">
          <li>Photos : {photos?.n ?? 0} photo(s) proposée(s), à garder ou remplacer</li>
          <li>Quantité : précédente valeur {weight(lot.estimated_weight_kg)} (le poids réel n&apos;est jamais repris)</li>
          <li>Prix : précédent {eur(lot.price_per_t_cents, { decimals: false })}/t, comparé au prix suggéré du jour</li>
          {(docs?.n ?? 0) > 0 && <li>Documents : {docs!.n} à reconfirmer pour ce lot (un certificat ne vaut pas automatiquement pour un nouveau lot)</li>}
          <li>Déclaration de non-dangerosité, renouvelée à chaque publication</li>
        </ul>
      </Card>
      <Card>
        <form action={republishAction} className="flex flex-col gap-3">
          <input type="hidden" name="id" value={lot.id} />
          {online && (
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" name="confirm_extra" value="1" required /> Je mets en vente un lot supplémentaire
            </label>
          )}
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-semibold">Mise en ligne</legend>
            <label className="flex items-center gap-2 text-sm"><input type="radio" name="schedule" value="0" defaultChecked /> Dès que j&apos;aurai confirmé</label>
            <label className="flex flex-wrap items-center gap-2 text-sm">
              <input type="radio" name="schedule" value="1" /> Programmer : disponible à partir du
              <input type="date" name="available_from" min={tomorrow} max={max} className="rounded-lg border border-line bg-bg-1 px-2 py-1" aria-label="Date de disponibilité" />
            </label>
            <p className="text-xs text-text-3">Un lot programmé est visible (« Disponible à partir du … ») mais ne peut pas être acheté avant cette date.</p>
          </fieldset>
          <label className="flex flex-wrap items-center gap-2 text-sm">
            Me le rappeler chaque
            <Select name="reminder" defaultValue={reminder ? String(reminder.weekday) : ""} className="w-auto">
              <option value="">— pas de rappel —</option>
              {DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
            </Select>
          </label>
          <div className="flex flex-wrap gap-2">
            <Button name="mode" value="republish"><CopyPlus aria-hidden className="h-4 w-4" /> Remettre en vente</Button>
            <Button name="mode" value="duplicate" variant="secondary">Dupliquer en brouillon</Button>
            <Link href={`/app/vendre/lots/${lot.id}`} className="inline-flex items-center px-3 text-sm underline">Annuler</Link>
          </div>
          <p className="text-xs text-text-3">Rien n&apos;est publié automatiquement : le nouveau lot reste un brouillon jusqu&apos;à votre confirmation.</p>
        </form>
        {reminder && (
          <form action={reminderAction} className="mt-3 border-t border-line pt-3 text-sm">
            <input type="hidden" name="id" value={lot.id} />
            <input type="hidden" name="reminder" value="" />
            Rappel actif chaque {DAYS[reminder.weekday]}. <button className="underline">Supprimer le rappel</button>
          </form>
        )}
      </Card>
    </div>
  );
}
