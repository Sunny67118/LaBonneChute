/** Catalogue (un seul composant) : public (/catalogue) et dans l'espace (/app/acheter/catalogue). */
import { nowMs } from "@/lib/time";
import Link from "next/link";
import { Suspense } from "react";
import { BellPlus, LogIn } from "lucide-react";
import type { Ctx } from "@/server/auth";
import { catalogSearch } from "@/server/lots";
import { getEmbedder, semanticSearchEnabled } from "@/server/search/embedder";
import { getNumber } from "@/server/settings";
import { EmptyState, Flash } from "@/components/ui";
import { LotCard } from "@/components/lot-card";
import { CatalogueFilters } from "./filters";
import { CatalogueResults } from "./results";
import { eur } from "@/lib/format";

export async function CatalogueView({ sp, ctx, basePath, onlyFavorites = false }: { sp: Record<string, string | undefined>; ctx: Ctx | null; basePath: string; onlyFavorites?: boolean }) {
  const radius = await getNumber("match_radius_km");
  const org = ctx?.org ?? null;
  const origin = org?.lat != null && org.lng != null ? { lat: org.lat, lng: org.lng } : null;
  const maxDist = onlyFavorites ? undefined : sp.distance === "tout" ? undefined : Number(sp.distance ?? (origin ? radius : 0)) || undefined;
  // Précharge le modèle de recherche dès l'ouverture du catalogue (sans attendre).
  if (semanticSearchEnabled()) getEmbedder().catch(() => undefined);
  const { lots, mode } = await catalogSearch(
    origin,
    {
      material: sp.matiere || undefined,
      form: sp.forme || undefined,
      condition: sp.etat || undefined,
      maxPricePerT: sp.prix ? Number(sp.prix) : undefined,
      maxDistanceKm: maxDist,
      q: sp.q || undefined,
    },
    org?.id,
    { sort: sp.tri, favoritesOf: org?.id, onlyFavorites },
  );
  const canFavorite = Boolean(org?.can_buy);
  const now = nowMs();
  const alertHref = `/app/acheter/alertes?${new URLSearchParams(Object.entries({ matiere: sp.matiere ?? "", forme: sp.forme ?? "", prix: sp.prix ?? "" }).filter(([, v]) => v)).toString()}`;
  return (
    <div className="flex flex-col gap-4">
      <Flash sp={sp} />
      {!onlyFavorites && (
        <Suspense fallback={<div className="skeleton h-16" />}>
          <CatalogueFilters count={lots.length} hasOrigin={Boolean(origin)} defaultRadius={radius} searchMode={mode} />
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
    </div>
  );
}
