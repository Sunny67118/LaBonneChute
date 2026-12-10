/** Catalogue (un seul composant) : public (/catalogue) et dans l'espace (/app/acheter/catalogue). */
import { nowMs } from "@/lib/time";
import Link from "next/link";
import { Suspense } from "react";
import { BellPlus, LogIn } from "lucide-react";
import type { Ctx } from "@/server/auth";
import { catalogSearch } from "@/server/lots";
import { warmEmbedder } from "@/server/search/embedder";
import { getNumber } from "@/server/settings";
import { EmptyState, Flash } from "@/components/ui";
import { LotCard } from "@/components/lot-card";
import { CatalogueFilters } from "./filters";
import { CatalogueResults } from "./results";
import { eur } from "@/lib/format";
import { getDb } from "@/server/db";
import { loadSpecRefs } from "@/server/specs";
import { compatibility, defsFor, formatSpecValue, isFilled, type FieldDef, type RequirementCriteria, type Specs, type Verdict } from "@/lib/specs";
import { CompareBar } from "./compare";

/** Facettes de la famille choisie, lues dans l'URL (`f_<clé>`, `f_<clé>_min`, `f_<clé>_max`) et validées contre les définitions. */
function readFacets(defs: FieldDef[], sp: Record<string, string | undefined>) {
  const out: Record<string, { eq?: string; min?: number; max?: number }> = {};
  for (const d of defs.filter((x) => x.filterable)) {
    const eq = sp[`f_${d.key}`];
    const min = sp[`f_${d.key}_min`];
    const max = sp[`f_${d.key}_max`];
    const c: { eq?: string; min?: number; max?: number } = {};
    if (eq) c.eq = eq.slice(0, 80);
    if (min && Number.isFinite(Number(min))) c.min = Number(min);
    if (max && Number.isFinite(Number(max))) c.max = Number(max);
    if (Object.keys(c).length) out[d.key] = c;
  }
  return out;
}

export async function CatalogueView({ sp, ctx, basePath, onlyFavorites = false }: { sp: Record<string, string | undefined>; ctx: Ctx | null; basePath: string; onlyFavorites?: boolean }) {
  const radius = await getNumber("match_radius_km");
  const org = ctx?.org ?? null;
  const origin = org?.lat != null && org.lng != null ? { lat: org.lat, lng: org.lng } : null;
  const maxDist = onlyFavorites ? undefined : sp.distance === "tout" ? undefined : Number(sp.distance ?? (origin ? radius : 0)) || undefined;
  // Précharge le modèle de recherche dès l'ouverture du catalogue (sans attendre).
  warmEmbedder();
  const refs = await loadSpecRefs();
  const famDefs = sp.matiere ? defsFor(refs.defs, sp.matiere) : [];
  const facets = famDefs.filter((d) => d.filterable && d.family !== "commun");
  const db = await getDb();
  const reqs = org?.can_buy
    ? await db.query<{ id: string; name: string; material: string; criteria: RequirementCriteria }>("select id, name, material, criteria from buyer_requirements where organization_id = $1 and active order by updated_at desc limit 20", [org.id])
    : [];
  const req = reqs.find((r) => r.id === sp.besoin) ?? null;
  const found = await catalogSearch(
    origin,
    {
      material: sp.matiere || undefined,
      form: sp.forme || undefined,
      condition: sp.etat || undefined,
      maxPricePerT: sp.prix ? Number(sp.prix) : undefined,
      maxDistanceKm: maxDist,
      q: sp.q || undefined,
      spec: readFacets(famDefs, sp),
      certified: sp.certif === "1",
      minCompleteness: sp.score ? Number(sp.score) || undefined : undefined,
    },
    org?.id,
    { sort: sp.tri === "pour_vous" ? undefined : sp.tri, favoritesOf: org?.id, onlyFavorites },
  );
  const { mode } = found;
  // Ligne « fiche » de chaque carte et compatibilité avec le cahier des charges choisi (tri « Pour vous »).
  const defsCache = new Map<string, FieldDef[]>();
  const defsOf = (m: string, c: string) => {
    const k = `${m}|${c}`;
    if (!defsCache.has(k)) defsCache.set(k, defsFor(refs.defs, m, c));
    return defsCache.get(k)!;
  };
  const rank: Record<Verdict, number> = { conforme: 0, a_verifier: 1, non_conforme: 2 };
  let lots = found.lots.map((l) => {
    const d = defsOf(l.material, l.condition);
    const specs = (l.specs ?? {}) as Specs;
    const specLine = d.filter((x) => x.show_in_card && isFilled(specs[x.key])).slice(0, 3).map((x) => formatSpecValue(x, specs[x.key])).join(" · ") || null;
    const verdict = req ? compatibility(d, req, { material: l.material, specs, grade: l.grade, spec_certified: l.spec_certified, completeness: l.completeness, estimated_weight_kg: l.estimated_weight_kg }).verdict : null;
    return { ...l, specLine, verdict };
  });
  if (req) lots = lots.filter((l) => l.verdict !== "non_conforme").sort((a, b) => rank[a.verdict!] - rank[b.verdict!]);
  const canFavorite = Boolean(org?.can_buy);
  const now = nowMs();
  const alertHref = `/app/acheter/alertes?${new URLSearchParams(Object.entries({ matiere: sp.matiere ?? "", forme: sp.forme ?? "", prix: sp.prix ?? "" }).filter(([, v]) => v)).toString()}`;
  return (
    <div className="flex flex-col gap-4">
      <Flash sp={sp} />
      {!onlyFavorites && (
        <Suspense fallback={<div className="skeleton h-16" />}>
          <CatalogueFilters
            count={lots.length}
            hasOrigin={Boolean(origin)}
            defaultRadius={radius}
            searchMode={mode}
            facets={facets.map((d) => ({ key: d.key, label: d.label_fr, type: d.type, unit: d.unit, options: d.options }))}
            requirements={reqs.filter((r) => !sp.matiere || r.material === sp.matiere).map((r) => ({ id: r.id, name: r.name }))}
          />
        </Suspense>
      )}
      {!ctx && (
        <div className="flex flex-col items-start gap-3 rounded-[16px] border border-line bg-bg-2 p-4 sm:flex-row sm:items-center">
          <LogIn className="h-5 w-5 text-accent" aria-hidden />
          <p className="flex-1 text-sm text-text-2">Connectez-vous pour voir les distances depuis votre atelier, créer des alertes et acheter. Les adresses exactes ne sont jamais affichées avant paiement.</p>
          <Link href={`/connexion?next=${encodeURIComponent(basePath)}`} className="inline-flex min-h-11 items-center rounded-[12px] bg-accent px-4 text-sm font-semibold text-on-accent">
            Se connecter
          </Link>
        </div>
      )}
      {lots.length === 0 ? (
        <EmptyState
          title={onlyFavorites ? "Aucun favori pour l'instant" : "Aucun lot ne correspond à votre recherche"}
          action={
            onlyFavorites ? (
              <Link href="/app/acheter/catalogue" className="inline-flex min-h-11 items-center rounded-[12px] bg-accent px-4 text-sm font-semibold text-on-accent">Parcourir le catalogue</Link>
            ) : (
              <Link href={ctx ? alertHref : "/connexion?next=/app/acheter/alertes"} className="inline-flex min-h-11 items-center gap-2 rounded-[12px] bg-accent px-4 text-sm font-semibold text-on-accent">
                <BellPlus className="h-4 w-4" aria-hidden /> Créer une alerte pour cette recherche
              </Link>
            )
          }
        >
          {onlyFavorites ? "Touchez le cœur d'un lot pour le retrouver ici." : "Élargissez la distance ou les filtres, ou soyez prévenu dès qu'un lot correspondant est publié."}
        </EmptyState>
      ) : (
        <CatalogueResults
          center={origin ? [origin.lat, origin.lng] : undefined}
          radiusKm={origin && maxDist ? maxDist : undefined}
          cards={lots.map((l) => ({
            id: l.id,
            node: (
              <LotCard
                href={`${basePath}/${l.id}`}
                canFavorite={canFavorite}
                canCompare={Boolean(ctx)}
                lot={{
                  ...l,
                  distance: ctx && l.distance_km != null ? Math.round(l.distance_km) : null,
                  verified: l.seller_verified,
                  rating: l.rating,
                  newMidEurT: l.new_mid,
                  isNew: l.published_at ? now - new Date(l.published_at).getTime() < 3 * 86400_000 : false,
                }}
              />
            ),
          }))}
          points={lots.filter((l) => l.lat != null && l.lng != null).map((l) => ({ id: l.id, lat: l.lat!, lng: l.lng!, label: l.title, material: l.material, isNew: l.published_at ? now - new Date(l.published_at).getTime() < 3 * 86400_000 : false }))}
          lots={lots.map((l) => ({
            id: l.id,
            title: l.title,
            material: l.material,
            price: eur(l.total_price_cents, { decimals: false }),
            perT: eur(l.price_per_t_cents, { decimals: false }),
            href: `${basePath}/${l.id}`,
            distance: ctx && l.distance_km != null ? Math.round(l.distance_km) : null,
          }))}
        />
      )}
      {ctx && <CompareBar />}
    </div>
  );
}
