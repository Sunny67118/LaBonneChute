/**
 * Logo officiel (public/brand). Deux variantes du même tracé, jamais recolorées à la volée ni déformées :
 * noir sur thème clair, blanc sur thème sombre. La bascule est faite en CSS (.brand-light / .brand-dark)
 * pour suivre data-theme y compris « system », sans scintillement à l'hydratation.
 * Zone de protection : marge minimale de 25 % de la hauteur autour du symbole (gap + padding).
 */
export function Logo({ compact = false, size = 32 }: { compact?: boolean; size?: number }) {
  const w = Math.round(size / 0.9362);
  return (
    <span role="img" className="inline-flex items-center gap-2 py-0.5" aria-label="La Bonne Chute">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/logo_la_bonne_chute.svg" alt="" width={w} height={size} className="brand-light" style={{ height: size, width: "auto" }} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/logo_la_bonne_chute_white.svg" alt="" width={w} height={size} className="brand-dark" style={{ height: size, width: "auto" }} />
      {!compact && <span aria-hidden className="font-display text-[17px] font-bold tracking-tight">La Bonne Chute</span>}
    </span>
  );
}
