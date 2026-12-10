import Link from "next/link";
import { Trash2 } from "lucide-react";
import { requireOrg } from "@/server/auth";
import { loadSpecRefs } from "@/server/specs";
import { countCompatible, listRequirements } from "@/server/requirements";
import { Badge, Button, Card, EmptyState, Flash, PageHeader } from "@/components/ui";
import { RequirementForm } from "@/components/specs/requirement-form";
import { materialLabel, weight } from "@/lib/format";
import { requirementOpAction, saveRequirementAction } from "@/app/actions/specs";

export const metadata = { title: "Cahiers des charges" };

const FREQ: Record<string, string> = { ponctuel: "ponctuel", hebdomadaire: "chaque semaine", mensuel: "chaque mois", trimestriel: "chaque trimestre" };

/** Cahiers des charges acheteur (K8.5) : critères techniques → verdict de compatibilité sur chaque lot. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireOrg();
  const [refs, reqs] = await Promise.all([loadSpecRefs(), listRequirements(ctx.org.id)]);
  const counts = await Promise.all(reqs.map((r) => (r.active ? countCompatible(r) : null)));
  const editing = sp.edit ? reqs.find((r) => r.id === sp.edit) : undefined;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
      <div>
        <PageHeader eyebrow="Acheter" title="Cahiers des charges" subtitle="Décrivez la matière dont vous avez besoin : chaque lot reçoit un verdict Conforme, À vérifier ou Non conforme." />
        <Flash sp={sp} />
        <Card>
          <h2 className="mb-3 font-display text-lg font-semibold">{editing ? `Modifier « ${editing.name} »` : "Nouveau cahier des charges"}</h2>
          <RequirementForm key={editing?.id ?? "new"} defs={refs.defs} grades={refs.grades} initial={editing} action={saveRequirementAction} />
          {editing && <Link href="/app/acheter/besoins" className="mt-2 inline-block text-sm underline">Annuler la modification</Link>}
        </Card>
      </div>
      <div className="flex flex-col gap-2 lg:pt-20">
        {reqs.length === 0 && <EmptyState chuti="À quoi sert un cahier des charges ?" title="Aucun cahier des charges">Créez-en un pour filtrer le catalogue sur la matière vraiment utilisable par votre atelier.</EmptyState>}
        {reqs.map((r, i) => {
          const n = counts[i];
          return (
            <Card key={r.id} className="flex flex-col gap-2 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{r.name} <Badge tone={r.active ? "green" : "neutral"}>{r.active ? "actif" : "en pause"}</Badge></p>
                  <p className="text-sm text-muted">
                    {materialLabel(r.material)}
                    {r.criteria.grades?.length ? ` — ${r.criteria.grades.join(", ")}` : ""}
                    {r.quantity_kg ? ` — ${weight(r.quantity_kg)}` : ""}
                    {r.frequency ? ` ${FREQ[r.frequency] ?? r.frequency}` : ""}
                    {r.criteria.certificate_required ? " — certificat exigé" : ""}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Link href={`/app/acheter/besoins?edit=${r.id}`} className="rounded-lg px-3 py-2 text-sm font-medium hover:bg-bg-3">Modifier</Link>
                  <form action={requirementOpAction}><input type="hidden" name="id" value={r.id} /><Button variant="secondary">{r.active ? "Pause" : "Activer"}</Button></form>
                  <form action={requirementOpAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="op" value="delete" /><Button variant="ghost" aria-label={`Supprimer ${r.name}`}><Trash2 aria-hidden className="h-4 w-4" /></Button></form>
                </div>
              </div>
              {n && (
                <p className="text-sm">
                  Lots en ligne : <strong className="text-success">{n.conforme} conformes</strong>, {n.a_verifier} à vérifier, <span className="text-text-3">{n.non_conforme} non conformes</span>
                  {" — "}
                  <Link className="font-semibold text-accent underline" href={`/app/acheter/catalogue?besoin=${r.id}&matiere=${r.material}`}>Voir les lots compatibles</Link>
                </p>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
