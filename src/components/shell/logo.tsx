/** Logo : fichier de marque /public/brand (typographique provisoire, voir DECISIONS D10). */
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/logo_la_bonne_chute.svg" alt="" width={32} height={32} className="h-8 w-8" />
      {!compact && <span className="font-display text-[17px] font-bold tracking-tight">La Bonne Chute</span>}
    </span>
  );
}
