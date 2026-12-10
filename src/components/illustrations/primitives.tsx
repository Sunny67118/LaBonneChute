/**
 * Primitives d'illustration (Prompt 5, P1) : dessinées pour La Bonne Chute, sans logo, sans visage, sans emoji.
 * Couleurs = variables CSS du thème (clair / sombre), avec une valeur de repli pour les fichiers SVG statiques
 * de /public/illustrations. Chaque primitive est un groupe <g> positionné par `x`, `y`, `s` (échelle).
 */
import type { ReactNode } from "react";

export const C = {
  sell: "var(--accent-sell, #ff7a33)",
  buy: "var(--accent-buy, #3ddc97)",
  ink: "var(--text-1, #e8eaed)",
  muted: "var(--text-2, #9aa4ae)",
  faint: "var(--text-3, #6b7681)",
  line: "var(--line, #2c343c)",
  strong: "var(--line-strong, #3a444e)",
  bg: "var(--bg-2, #1a1f24)",
  bg1: "var(--bg-1, #121518)",
  bg3: "var(--bg-3, #232a31)",
  info: "var(--info, #6fa8dc)",
  warn: "var(--warning, #f5b83d)",
  danger: "var(--danger, #ff6b6b)",
} as const;

type P = { x?: number; y?: number; s?: number; children?: ReactNode };
const T = ({ x = 0, y = 0, s = 1, children }: P) => <g transform={`translate(${x} ${y}) scale(${s})`}>{children}</g>;

/** Atelier (toit en dents de scie), 80 × 56. */
export function Workshop({ tone = C.sell, ...p }: P & { tone?: string }) {
  return (
    <T {...p}>
      <path d="M0 56V20l16-12v12l16-12v12l16-12v12l16-12v48z" fill={C.bg3} stroke={C.strong} strokeWidth="1.5" strokeLinejoin="round" />
      <rect x="66" y="0" width="8" height="22" fill={C.bg3} stroke={C.strong} strokeWidth="1.5" />
      <rect x="8" y="32" width="18" height="24" rx="1" fill={C.bg1} stroke={C.strong} strokeWidth="1.2" />
      <rect x="36" y="30" width="12" height="9" rx="1" fill={tone} opacity="0.85" />
      <rect x="52" y="30" width="12" height="9" rx="1" fill={tone} opacity="0.55" />
    </T>
  );
}

/** Palette de chutes (plaques empilées), 44 × 26. */
export function Pallet({ tone = C.sell, ...p }: P & { tone?: string }) {
  return (
    <T {...p}>
      <rect x="0" y="20" width="44" height="6" rx="1" fill={C.muted} opacity="0.6" />
      <rect x="4" y="13" width="34" height="6" rx="1.5" fill={tone} />
      <rect x="8" y="6" width="30" height="6" rx="1.5" fill={tone} opacity="0.8" />
      <rect x="2" y="0" width="22" height="5" rx="1.5" fill={tone} opacity="0.6" />
    </T>
  );
}

/** Téléphone avec cadre de visée, 34 × 60. */
export function Phone({ screen, ...p }: P & { screen?: ReactNode }) {
  return (
    <T {...p}>
      <rect x="0" y="0" width="34" height="60" rx="6" fill={C.bg1} stroke={C.ink} strokeWidth="1.8" />
      <rect x="4" y="7" width="26" height="44" rx="2" fill={C.bg3} />
      <rect x="13" y="54" width="8" height="2" rx="1" fill={C.muted} />
      {screen ?? (
        <g stroke={C.buy} strokeWidth="1.6" fill="none">
          <path d="M8 14v-3h3M26 14v-3h-3M8 44v3h3M26 44v3h-3" />
        </g>
      )}
    </T>
  );
}

/** Camion plateau, 72 × 34. */
export function Truck({ load = true, ...p }: P & { load?: boolean }) {
  return (
    <T {...p}>
      <rect x="0" y="12" width="48" height="12" rx="1.5" fill={C.bg3} stroke={C.strong} strokeWidth="1.5" />
      <path d="M48 24V8h12l10 9v7z" fill={C.info} opacity="0.9" stroke={C.strong} strokeWidth="1.5" strokeLinejoin="round" />
      <rect x="53" y="11" width="8" height="6" rx="1" fill={C.bg1} />
      {load && <Pallet x={4} y={-12} s={0.9} />}
      <circle cx="12" cy="27" r="5" fill={C.bg1} stroke={C.ink} strokeWidth="1.8" />
      <circle cx="58" cy="27" r="5" fill={C.bg1} stroke={C.ink} strokeWidth="1.8" />
    </T>
  );
}

/** Feuille de calcul, 64 × 48. */
export function Sheet({ rows = 4, highlight = 1, ...p }: P & { rows?: number; highlight?: number }) {
  return (
    <T {...p}>
      <rect x="0" y="0" width="64" height="48" rx="3" fill={C.bg} stroke={C.strong} strokeWidth="1.5" />
      <rect x="0" y="0" width="64" height="9" rx="3" fill={C.buy} opacity="0.85" />
      {Array.from({ length: rows }, (_, i) => (
        <g key={i}>
          <rect x="4" y={13 + i * 8.5} width="56" height="6" rx="1" fill={i === highlight ? C.sell : C.bg3} opacity={i === highlight ? 0.7 : 1} />
          <path d={`M22 ${13 + i * 8.5}v6M40 ${13 + i * 8.5}v6`} stroke={C.line} strokeWidth="1" />
        </g>
      ))}
    </T>
  );
}

/** Serveur / logiciel de gestion (ERP), 46 × 56 : uniquement un nom générique en texte, jamais un logo. */
export function Server({ label, ...p }: P & { label?: string }) {
  return (
    <T {...p}>
      {[0, 18, 36].map((y) => (
        <g key={y}>
          <rect x="0" y={y} width="46" height="16" rx="3" fill={C.bg3} stroke={C.strong} strokeWidth="1.5" />
          <circle cx="8" cy={y + 8} r="2" fill={C.buy} />
          <rect x="14" y={y + 6} width="24" height="4" rx="2" fill={C.line} />
        </g>
      ))}
      {label && <text x="23" y="68" textAnchor="middle" fontSize="9" fontWeight="600" fill={C.muted} fontFamily="inherit">{label}</text>}
    </T>
  );
}

/** Bloc « API / plateforme », 56 × 40. */
export function Hub({ label, ...p }: P & { label?: string }) {
  return (
    <T {...p}>
      <rect x="0" y="0" width="56" height="40" rx="8" fill={C.bg} stroke={C.sell} strokeWidth="2" />
      <path d="M14 20h28M28 10v20" stroke={C.sell} strokeWidth="2.5" strokeLinecap="round" opacity="0.7" />
      <circle cx="28" cy="20" r="5" fill={C.sell} />
      {label && <text x="28" y="54" textAnchor="middle" fontSize="9" fontWeight="600" fill={C.muted} fontFamily="inherit">{label}</text>}
    </T>
  );
}

/** Graphique de prévision (barres passées, bande future), 80 × 48. */
export function ForecastChart(p: P) {
  const past = [18, 26, 20, 30, 24, 28];
  return (
    <T {...p}>
      <rect x="0" y="0" width="80" height="48" rx="4" fill={C.bg} stroke={C.strong} strokeWidth="1.2" />
      {past.map((h, i) => <rect key={i} x={6 + i * 8} y={42 - h} width="5" height={h} rx="1" fill={C.sell} />)}
      <path d="M54 14 L76 10 L76 34 L54 30 Z" fill={C.info} opacity="0.25" />
      <path d="M54 22 L76 22" stroke={C.info} strokeWidth="2" strokeDasharray="3 2" />
      <path d="M53 4v40" stroke={C.faint} strokeWidth="1" strokeDasharray="2 2" />
    </T>
  );
}

/** Jauge (feu vert), 44 × 26. */
export function GaugeArc({ value = 0.8, ...p }: P & { value?: number }) {
  const a = Math.PI * (1 - value);
  return (
    <T {...p}>
      <path d="M4 24a18 18 0 0 1 36 0" fill="none" stroke={C.line} strokeWidth="5" strokeLinecap="round" />
      <path d={`M4 24a18 18 0 0 1 ${22 + 18 * Math.cos(a) - 4} ${-18 * Math.sin(a)}`} fill="none" stroke={value >= 0.8 ? C.buy : C.warn} strokeWidth="5" strokeLinecap="round" />
    </T>
  );
}

/** Repère de carte, 16 × 22. */
export function Pin({ tone = C.sell, ...p }: P & { tone?: string }) {
  return (
    <T {...p}>
      <path d="M8 22s8-8.5 8-14A8 8 0 0 0 0 8c0 5.5 8 14 8 14z" fill={tone} />
      <circle cx="8" cy="8" r="3" fill={C.bg} />
    </T>
  );
}

/** Coche dans un cercle, 20 × 20. */
export function Check({ tone = C.buy, ...p }: P & { tone?: string }) {
  return (
    <T {...p}>
      <circle cx="10" cy="10" r="10" fill={tone} />
      <path d="M5.5 10.5l3 3 6-7" fill="none" stroke={C.bg} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </T>
  );
}

/** Flèche pointillée. */
export function Arrow({ d, tone = C.faint }: { d: string; tone?: string }) {
  return <path d={d} fill="none" stroke={tone} strokeWidth="1.8" strokeDasharray="4 4" strokeLinecap="round" markerEnd="url(#lbc-arrow)" />;
}

/** Définitions communes (pointe de flèche). */
export function Defs() {
  return (
    <defs>
      <marker id="lbc-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M0 0L10 5L0 10z" fill={C.faint} />
      </marker>
    </defs>
  );
}

export interface IllusProps {
  className?: string;
  /** Texte alternatif ; vide = décorative (aria-hidden). */
  title?: string;
}

/** Cadre SVG commun : rôle image + titre, ou décoratif. */
export function Frame({ w, h, title, className, children }: IllusProps & { w: number; h: number; children: ReactNode }) {
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title} xmlns="http://www.w3.org/2000/svg">
      {title && <title>{title}</title>}
      <Defs />
      {children}
    </svg>
  );
}
