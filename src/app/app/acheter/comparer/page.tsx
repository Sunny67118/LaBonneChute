import Link from "next/link";
import clsx from "clsx";
import { z } from "zod";
import { requireOrg } from "@/server/auth";
import { getDb } from "@/server/db";
import { loadSpecRefs } from "@/server/specs";
import { EmptyState, PageHeader } from "@/components/ui";
import { ProvenanceBadge, SpecLabelBadge } from "@/components/specs/spec-bits";
import { defsFor, formatSpecValue, isFilled, type FieldDef, type ProvenanceMap, type SpecLabel, type Specs } from "@/lib/specs";
import { haversineKm } from "@/lib/geo";
import { eur, materialLabel, num, weight } from "@/lib/format";

export const metadata = { title: "Comparer des lots" };

interface L {
  id: string;
  title: string;
  reference: string;
  material: string;
  condition: string;
  total_price_cents: string;
  price_per_t_cents: string;
  estimated_weight_kg: string;
  lat: number | null;
  lng: number | null;
  specs: Specs;
  spec_provenance: ProvenanceMap;
  completeness: number;
  spec_label: SpecLabel;
  status: string;
}

/** Comparateur (K8.4) : 2 à 4 lots côte à côte sur les champs de leur famille, différences mises en évidence. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireOrg();
  const ids = (sp.ids ?? "").split(",").filter((x) => z.string().uuid().safeParse(x).success).slice(0, 4);
  const db = await getDb();
  const lots = ids.length
    ? await db.query<L>(
        `select id, title, reference, material, condition, total_price_cents, price_per_t_cents, estimated_weight_kg, lat, lng, specs, spec_provenance, completeness, spec_label, status
         from lots where id = any($1::uuid[]) and status <> 'brouillon'`,
        [ids],
      )
    : [];
  lots.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  if (lots.length < 2)
    return (
      <div>
        <PageHeader eyebrow="Acheter" title="Comparer des lots" />
        <EmptyState title="Sélectionnez au moins deux lots" action={<Link className="font-semibold text-accent underline" href="/app/acheter/catalogue">Parcourir le catalogue</Link>}>
          Cochez « Comparer » sur 2 à 4 cartes du catalogue.
        </EmptyState>
      </div>
    );
  const refs = await loadSpecRefs();
  // Union des champs des familles comparées (champs communs une seule fois), dans l'ordre des sections.
  const seen = new Set<string>();
  const rows: FieldDef[] = [];
  for (const l of lots) for (const d of defsFor(refs.defs, l.material, l.condition)) if (!seen.has(d.key)) {
      seen.add(d.key);
      rows.push(d);
    }
  const shown = rows.filter((d) => lots.some((l) => isFilled(l.specs[d.key])));
  const differs = (d: FieldDef) => new Set(lots.map((l) => JSON.stringify(l.specs[d.key] ?? null))).size > 1;
  const org = ctx.org;
  const mixed = new Set(lots.map((l) => l.material)).size > 1;
  const cell = "border-b border-line px-3 py-2 align-top";
  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow="Acheter" title="Comparer des lots" subtitle="Les lignes surlignées diffèrent d'un lot à l'autre." />
      {mixed && <p className="text-sm text-warning">Les lots comparés sont de matières différentes : seuls les champs communs sont directement comparables.</p>}
      <div className="overflow-x-auto rounded-xl border border-line bg-bg-2">
        <table className="w-full min-w-[640px] text-sm">
          <caption className="sr-only">Comparaison des fiches techniques</caption>
          <thead>
            <tr>
              <th scope="col" className={clsx(cell, "w-48 text-left text-text-3")}>Critère</th>
              {lots.map((l) => (
                <th key={l.id} scope="col" className={clsx(cell, "text-left")}>
                  <Link href={`/app/acheter/catalogue/${l.id}`} className="font-display font-semibold hover:underline">{l.title}</Link>
                  <span className="block text-xs font-normal text-text-3">Réf. {l.reference}{l.status !== "publie" ? " — plus disponible" : ""}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[
              ["Matière", (l: L) => materialLabel(l.material)],
              ["Prix", (l: L) => `${eur(l.total_price_cents, { decimals: false })} (${eur(l.price_per_t_cents, { decimals: false })}/t)`],
              ["Poids estimé", (l: L) => weight(l.estimated_weight_kg)],
              ["Distance", (l: L) => (org.lat != null && l.lat != null ? `${num(haversineKm(org.lat, org.lng!, l.lat, l.lng!), 0)} km` : "—")],
            ].map(([k, f]) => (
              <tr key={k as string}>
                <th scope="row" className={clsx(cell, "text-left font-medium text-text-2")}>{k as string}</th>
                {lots.map((l) => <td key={l.id} className={clsx(cell, "tabular")}>{(f as (l: L) => string)(l)}</td>)}
              </tr>
            ))}
            <tr>
              <th scope="row" className={clsx(cell, "text-left font-medium text-text-2")}>Fiche</th>
              {lots.map((l) => <td key={l.id} className={cell}><SpecLabelBadge label={l.spec_label} score={l.completeness} /></td>)}
            </tr>
            {shown.map((d) => {
              const diff = differs(d);
              return (
                <tr key={d.key} className={clsx(diff && "bg-accent/6")}>
                  <th scope="row" className={clsx(cell, "text-left font-medium text-text-2")}>
                    {d.label_fr}
                    {diff && <span className="sr-only"> (différent)</span>}
                  </th>
                  {lots.map((l) => (
                    <td key={l.id} className={clsx(cell, "tabular", !isFilled(l.specs[d.key]) && "text-text-3")}>
                      {formatSpecValue(d, l.specs[d.key])}
                      {d.sensitive && isFilled(l.specs[d.key]) && l.spec_provenance[d.key] && <span className="ml-1 inline-block"><ProvenanceBadge p={l.spec_provenance[d.key]} compact /></span>}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
