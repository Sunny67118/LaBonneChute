/**
 * Graphiques SVG légers (sans bibliothèque) : rendus côté serveur, tracé progressif en CSS
 * (classe .draw + pathLength=1), version réduite automatique via prefers-reduced-motion.
 */
import clsx from "clsx";

function scale(values: number[], w: number, h: number, pad = 2) {
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = max - min || 1;
  const step = values.length > 1 ? (w - pad * 2) / (values.length - 1) : 0;
  return values.map((v, i) => [pad + i * step, h - pad - ((v - min) / span) * (h - pad * 2)] as const);
}

function smoothPath(pts: readonly (readonly [number, number])[]) {
  if (pts.length === 0) return "";
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const cx = (x0 + x1) / 2;
    d += ` C${cx.toFixed(1)},${y0.toFixed(1)} ${cx.toFixed(1)},${y1.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`;
  }
  return d;
}

export function Sparkline({ values, color = "var(--accent)", className }: { values: number[]; color?: string; className?: string }) {
  const w = 120;
  const h = 32;
  const pts = scale(values, w, h);
  const line = smoothPath(pts);
  const id = `sg-${values.join("-").length}-${Math.round(values.reduce((a, b) => a + b, 0))}`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={className} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.28" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${w - 2},${h} L2,${h} Z`} fill={`url(#${id})`} className="rise" />
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" vectorEffect="non-scaling-stroke" pathLength={1} className="draw" style={{ ["--len" as string]: 1 }} />
    </svg>
  );
}

/** Courbe(s) en aires avec axe des mois et info-bulles natives (title). */
export function AreaChart({
  series,
  labels,
  height = 180,
  format = (n: number) => String(n),
  className,
}: {
  series: { name: string; values: number[]; color: string }[];
  labels: string[];
  height?: number;
  format?: (n: number) => string;
  className?: string;
}) {
  const w = 600;
  const h = height;
  const all = series.flatMap((s) => s.values);
  const max = Math.max(...all, 1);
  const pad = { l: 8, r: 8, t: 12, b: 22 };
  const step = labels.length > 1 ? (w - pad.l - pad.r) / (labels.length - 1) : 0;
  const y = (v: number) => pad.t + (1 - v / max) * (h - pad.t - pad.b);
  return (
    <figure className={clsx("w-full", className)}>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full" role="img" aria-label={series.map((s) => s.name).join(" et ")}>
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1={pad.l} x2={w - pad.r} y1={y(max * f)} y2={y(max * f)} stroke="var(--line)" strokeDasharray="2 4" />
        ))}
        {series.map((s, si) => {
          const pts = s.values.map((v, i) => [pad.l + i * step, y(v)] as const);
          const line = smoothPath(pts);
          return (
            <g key={s.name}>
              <path d={`${line} L${pad.l + (s.values.length - 1) * step},${h - pad.b} L${pad.l},${h - pad.b} Z`} fill={s.color} opacity={0.12} className="rise" style={{ animationDelay: `${si * 120}ms` }} />
              <path d={line} fill="none" stroke={s.color} strokeWidth="2.5" strokeLinecap="round" pathLength={1} className="draw" style={{ ["--len" as string]: 1, animationDelay: `${si * 120}ms` }} />
              {pts.map(([px, py], i) => (
                <circle key={i} cx={px} cy={py} r="9" fill="transparent" className="peer">
                  <title>{`${labels[i]} — ${s.name} : ${format(s.values[i])}`}</title>
                </circle>
              ))}
            </g>
          );
        })}
        {labels.map((l, i) =>
          i % Math.ceil(labels.length / 6) === 0 || i === labels.length - 1 ? (
            <text key={l + i} x={pad.l + i * step} y={h - 6} fontSize="11" fill="var(--text-3)" textAnchor={i === 0 ? "start" : i === labels.length - 1 ? "end" : "middle"}>
              {l}
            </text>
          ) : null,
        )}
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-4 text-xs text-text-2">
        {series.map((s) => (
          <span key={s.name} className="inline-flex items-center gap-1.5">
            <span aria-hidden className="h-2 w-4 rounded-full" style={{ background: s.color }} />
            {s.name}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

/** Barres horizontales comparatives (ex. ferrailleur vs La Bonne Chute). */
export function CompareBars({ items, format }: { items: { label: string; value: number; color: string; strong?: boolean }[]; format: (n: number) => string }) {
  const max = Math.max(...items.map((i) => Math.abs(i.value)), 1);
  return (
    <div className="flex flex-col gap-3">
      {items.map((it, i) => (
        <div key={it.label}>
          <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
            <span className={it.strong ? "font-semibold" : "text-text-2"}>{it.label}</span>
            <span className={clsx("tabular font-display", it.strong ? "text-lg font-bold" : "")}>{format(it.value)}</span>
          </div>
          <div className="h-3 overflow-hidden rounded-full bg-bg-3">
            <div
              className="h-full origin-left rounded-full transition-transform duration-500"
              style={{ width: `${(Math.max(0, it.value) / max) * 100}%`, background: it.color, animation: `rise 600ms var(--ease-enter) ${i * 80}ms both` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Anneau de progression (fin de vente, part d'objectif). */
export function Donut({ value, size = 88, color = "var(--accent)", children }: { value: number; size?: number; color?: string; children?: React.ReactNode }) {
  const r = 40;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="relative inline-grid place-items-center" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--line)" strokeWidth="9" />
        <circle cx="50" cy="50" r={r} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" pathLength={1} strokeDasharray={`${v} 1`} className="draw" style={{ ["--len" as string]: 1 }} />
      </svg>
      <div className="relative text-center">{children}</div>
    </div>
  );
}

/** Barres verticales simples (volumes mensuels). */
export function Bars({ values, labels, color = "var(--accent)", format }: { values: number[]; labels: string[]; color?: string; format: (n: number) => string }) {
  const max = Math.max(...values, 1);
  return (
    <div className="flex h-36 items-end gap-1.5" role="img" aria-label="Histogramme">
      {values.map((v, i) => (
        <div key={i} className="group flex h-full flex-1 flex-col items-center gap-1" title={`${labels[i]} : ${format(v)}`}>
          <div className="flex w-full flex-1 items-end">
            <div className="w-full rounded-t-md transition-[filter] group-hover:brightness-125" style={{ height: `${Math.max(2, (v / max) * 100)}%`, background: color, animation: `rise 500ms var(--ease-enter) ${Math.min(i, 10) * 40}ms both` }} />
          </div>
          <span className="text-[10px] text-text-3">{labels[i]}</span>
        </div>
      ))}
    </div>
  );
}
