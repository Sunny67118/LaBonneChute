/**
 * Carte de lot (3 tailles : sm / md / lg). Photo du vendeur ou illustration SVG de la matière.
 * Survol : élévation, zoom doux de l'image, ligne d'infos. Transition d'élément partagé vers la fiche lot.
 */
import Link from "next/link";
import { ViewTransition } from "react";
import clsx from "clsx";
import { BadgeCheck, MapPin, Star } from "lucide-react";
import { MaterialArt } from "./material-art";
import { MaterialDot } from "./ui";
import { FavoriteButton } from "./favorite-button";
import { conditionLabel, eur, materialLabel, weight } from "@/lib/format";
import { photoSources } from "@/server/photos";
import { CompareToggle } from "./catalogue/compare";
import { SpecLabelBadge } from "./specs/spec-bits";
import { VERDICT_LABELS, type SpecLabel, type Verdict } from "@/lib/specs";

export interface LotCardData {
  id: string;
  title: string;
  material: string;
  form: string | null;
  condition: string;
  estimated_weight_kg: string | number;
  total_price_cents: string | number;
  price_per_t_cents: string | number;
  photo?: string | null;
  photo_blur?: string | null;
  distance?: number | null;
  verified?: boolean;
  rating?: number | null;
  newMidEurT?: number | string | null;
  favorite?: boolean;
  isNew?: boolean;
  /** Dépôt prévisionnel : « Disponible à partir du … » (non achetable avant). */
  available_from?: string | null;
  /** Valeurs clés de la fiche (champs « affichés sur la carte »), ex. « S235JR · 6 à 12 mm ». */
  specLine?: string | null;
  spec_label?: SpecLabel;
  completeness?: number;
  /** Compatibilité avec le cahier des charges de l'acheteur. */
  verdict?: Verdict | null;
}

export function LotCard({ lot, href, size = "md", canFavorite = false, canCompare = false }: { lot: LotCardData; href: string; size?: "sm" | "md" | "lg"; canFavorite?: boolean; canCompare?: boolean }) {
  const perT = Number(lot.price_per_t_cents) / 100;
  const newMid = lot.newMidEurT == null ? null : Number(lot.newMidEurT);
  const vsNew = newMid && newMid > 0 ? Math.round((1 - perT / newMid) * 100) : null;
  return (
    <article className={clsx("edge lift group relative overflow-hidden rounded-[18px] border border-line bg-bg-2 elevated", size === "sm" && "w-64 shrink-0")}>
      <Link href={href} className="block focus-visible:outline-none" aria-label={`${lot.title} — ${eur(lot.total_price_cents, { decimals: false })}`}>
        <div className={clsx("relative overflow-hidden", size === "lg" ? "aspect-[16/10]" : "aspect-[4/3]")} style={{ borderBottom: `2px solid var(--mat-${lot.material}, var(--mat-autre))` }}>
          <ViewTransition name={`lot-${lot.id}`} share="morph" default="none">
            <div className="h-full w-full transition-transform duration-500 ease-[var(--ease-standard)] group-hover:scale-[1.04]">
              {lot.photo ? (
                <LotPicture path={lot.photo} blur={lot.photo_blur} sizes={size === "lg" ? "(min-width: 1024px) 50vw, 100vw" : "(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw"} />
              ) : (
                <MaterialArt material={lot.material} form={lot.form} seed={lot.id} label={`${materialLabel(lot.material)}${lot.form ? ` — ${lot.form}` : ""}`} />
              )}
            </div>
          </ViewTransition>
          <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
            <MaterialDot material={lot.material} label={materialLabel(lot.material)} className="glass" />
            {lot.isNew && <span className="pulse-once rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-on-accent">Nouveau</span>}
            {lot.available_from && new Date(lot.available_from) > new Date() && (
              <span className="glass rounded-full px-2 py-0.5 text-[11px] font-bold">Dès le {new Date(lot.available_from).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}</span>
            )}
          </div>
        </div>
        <div className="flex flex-col gap-1.5 p-4">
          <h3 className="line-clamp-1 font-display text-[15px] font-semibold">{lot.title}</h3>
          <p className="text-xs text-text-2">
            {conditionLabel(lot.condition)} · {weight(lot.estimated_weight_kg)}
          </p>
          {lot.specLine && <p className="line-clamp-1 text-xs font-medium text-text-1">{lot.specLine}</p>}
          {(lot.spec_label || lot.verdict) && (
            <p className="flex flex-wrap gap-1.5">
              {lot.spec_label && lot.spec_label !== "base" && <SpecLabelBadge label={lot.spec_label} />}
              {lot.verdict && (
                <span className={clsx("rounded-full px-2 py-0.5 text-xs font-semibold", lot.verdict === "conforme" ? "bg-success/15 text-success" : lot.verdict === "a_verifier" ? "bg-warning/15 text-warning" : "bg-danger/12 text-danger")}>
                  Cahier des charges : {VERDICT_LABELS[lot.verdict]}
                </span>
              )}
            </p>
          )}
          <div className="mt-1 flex items-end justify-between gap-2">
            <div>
              <p className="tabular font-display text-xl font-bold">{eur(lot.total_price_cents, { decimals: false })}</p>
              <p className="tabular text-xs text-text-2">{eur(lot.price_per_t_cents, { decimals: false })}/t</p>
            </div>
            {vsNew != null && vsNew > 0 && <span className="tabular rounded-full bg-success/12 px-2 py-0.5 text-xs font-semibold text-success">−{vsNew} % vs neuf</span>}
          </div>
          <div className="mt-1 flex items-center gap-3 border-t border-line pt-2 text-xs text-text-2">
            {lot.distance != null && (
              <span className="tabular inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" aria-hidden /> {lot.distance} km
              </span>
            )}
            {lot.verified && (
              <span className="inline-flex items-center gap-1 text-info">
                <BadgeCheck className="h-3.5 w-3.5" aria-hidden /> Vérifié
              </span>
            )}
            {lot.rating != null && (
              <span className="tabular inline-flex items-center gap-1">
                <Star className="h-3.5 w-3.5 fill-warning text-warning" aria-hidden /> {lot.rating.toFixed(1)}
              </span>
            )}
          </div>
        </div>
      </Link>
      {canFavorite && <FavoriteButton lotId={lot.id} initial={Boolean(lot.favorite)} className="absolute right-3 top-3" />}
      {canCompare && <CompareToggle lotId={lot.id} className="glass absolute bottom-auto left-3 top-12" />}
    </article>
  );
}

export function LotCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-[18px] border border-line bg-bg-2">
      <div className="skeleton aspect-[4/3] rounded-none" />
      <div className="flex flex-col gap-2 p-4">
        <div className="skeleton h-4 w-3/4" />
        <div className="skeleton h-3 w-1/2" />
        <div className="skeleton mt-2 h-6 w-1/3" />
      </div>
    </div>
  );
}

/** Photo responsive (AVIF puis WebP, 400/800/1600 px) avec vignette floue pendant le chargement. */
export function LotPicture({ path, blur, sizes, alt = "" }: { path: string; blur?: string | null; sizes: string; alt?: string }) {
  const s = photoSources(path);
  return (
    <picture className="block h-full w-full" style={blur ? { backgroundImage: `url(${blur})`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}>
      {s.srcSet && <source type="image/avif" srcSet={s.srcSet.avif} sizes={sizes} />}
      {s.srcSet && <source type="image/webp" srcSet={s.srcSet.webp} sizes={sizes} />}
      <img src={s.src} alt={alt} className="h-full w-full object-cover" loading="lazy" decoding="async" data-testid="lot-photo" />
    </picture>
  );
}
