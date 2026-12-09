import clsx from "clsx";

/** Tampon « ODD 12 » appliqué sur le certificat (animation .stamp, neutralisée en mouvement réduit). */
export function ImpactStamp({ id, className }: { id: string; className?: string }) {
  return (
    <div className={clsx("stamp pointer-events-none select-none", className)} aria-hidden>
      <svg viewBox="0 0 140 140" className="h-full w-full">
        <defs>
          <path id={`arc-${id}`} d="M70 70 m-50 0 a50 50 0 1 1 100 0 a50 50 0 1 1 -100 0" />
        </defs>
        <circle cx="70" cy="70" r="64" fill="none" stroke="#1f8a5b" strokeWidth="4" />
        <circle cx="70" cy="70" r="38" fill="none" stroke="#1f8a5b" strokeWidth="2" strokeDasharray="3 4" />
        <text fill="#1f8a5b" fontSize="10" fontWeight="700" letterSpacing="1.2">
          <textPath href={`#arc-${id}`}>MATIÈRE RÉEMPLOYÉE · ALSACE ·</textPath>
        </text>
        <text x="70" y="68" textAnchor="middle" fill="#1f8a5b" fontSize="20" fontWeight="800" fontFamily="var(--font-display)">ODD 12</text>
        <text x="70" y="86" textAnchor="middle" fill="#1f8a5b" fontSize="9" fontWeight="600">VÉRIFIABLE</text>
      </svg>
    </div>
  );
}
