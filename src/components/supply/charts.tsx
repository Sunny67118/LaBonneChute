/**
 * Graphiques du radar d'approvisionnement (SVG rendus côté serveur, sans bibliothèque).
 * Chaque graphique est doublé d'un tableau accessible (lecteurs d'écran, impression).
 */
import { fmtQty } from "@/lib/forecast/coverage";

export const SERIES_COLORS = ["var(--accent-buy)", "var(--info)", "var(--warning)", "var(--accent-sell)", "#8e7cc3", "#4fb0a5", "var(--text-3)"];
const W = 640;
const H = 240;
const PAD = { l: 52, r: 12, t: 12, b: 28 };

const dayLabel = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });

/** Couverture cumulée : aires empilées (médiane par source), bande P10–P90 du total, ligne du besoin. */
export function CoverageChart({
  weeks,
  stack,
  total,
  needCum,
}: {
  weeks: string[];
  stack: { id: string; label: string; p50: number[] }[];
  total: { h: number; p10: number; p50: number; p90: number }[];
  needCum: number[];
}) {
  const n = weeks.length;
  if (!n) return null;
  const max = Math.max(1, ...total.map((t) => t.p90), ...needCum) * 1.08;
  const x = (i: number) => PAD.l + (n === 1 ? 0 : (i / (n - 1)) * (W - PAD.l - PAD.r));
  const y = (v: number) => H - PAD.b - (v / max) * (H - PAD.t - PAD.b);
  const cum: number[][] = [];
  stack.forEach((s, k) => cum.push(s.p50.map((v, i) => v + (k ? cum[k - 1][i] : 0))));
  const area = (lo: number[] | null, hi: number[]) =>
    `M${hi.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" L")} L${(lo ?? hi.map(() => 0))
      .map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`)
      .reverse()
      .join(" L")} Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  return (
    <figure className="flex flex-col gap-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Couverture cumulée prévue par source, du cas prudent au cas favorable, et besoin cumulé">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="var(--grid-line)" />
            <text x={PAD.l - 6} y={y(t) + 4} textAnchor="end" fontSize="10" fill="var(--text-3)">{fmtQty(t)}</text>
          </g>
        ))}
        {stack.map((s, k) => (
          <path key={s.id} d={area(k ? cum[k - 1] : null, cum[k])} fill={SERIES_COLORS[k % SERIES_COLORS.length]} fillOpacity={0.55} stroke="none">
            <title>{s.label}</title>
          </path>
        ))}
        <path d={area(total.map((t) => t.p10), total.map((t) => t.p90))} fill="none" stroke="var(--text-2)" strokeDasharray="3 3" strokeWidth="1.2">
          <title>Fourchette : 8 cas sur 10</title>
        </path>
        <polyline points={needCum.map((v, i) => `${x(i)},${y(v)}`).join(" ")} fill="none" stroke="var(--danger)" strokeWidth="2.2" />
        {weeks.map((w, i) => (i % 2 === 0 || n <= 6 ? <text key={w} x={x(i)} y={H - 8} textAnchor="middle" fontSize="10" fill="var(--text-3)">{dayLabel(w)}</text> : null))}
      </svg>
      <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-2">
        {stack.map((s, k) => (
          <span key={s.id} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: SERIES_COLORS[k % SERIES_COLORS.length] }} />{s.label}</span>
        ))}
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 bg-danger" />Besoin cumulé</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-0 w-4 border-t border-dashed border-text-2" />Entre le cas prudent et le cas favorable</span>
      </figcaption>
      <details className="text-sm">
        <summary className="cursor-pointer text-text-2">Voir les valeurs en tableau</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">Couverture cumulée par semaine</caption>
            <thead><tr><th scope="col" className="py-1 pr-3">Semaine du</th><th scope="col" className="pr-3">Besoin cumulé</th><th scope="col" className="pr-3">Cas probable</th><th scope="col">Cas prudent – cas favorable</th></tr></thead>
            <tbody>
              {weeks.map((w, i) => (
                <tr key={w} className="border-t border-line">
                  <th scope="row" className="py-1 pr-3 font-normal">{dayLabel(w)}</th>
                  <td className="pr-3">{fmtQty(needCum[i])}</td>
                  <td className="pr-3">{fmtQty(total[i]?.p50 ?? 0)}</td>
                  <td>{fmtQty(total[i]?.p10 ?? 0)} – {fmtQty(total[i]?.p90 ?? 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

/** Historique (barres) puis prévision hebdomadaire : médiane et fourchette 8 cas sur 10. Vue vendeur. */
export function FlowChart({ history, forecast }: { history: { week: string; qty_kg: number }[]; forecast: { week: string; p10: number; p50: number; p90: number }[] }) {
  const items = [...history.map((h) => ({ week: h.week, v: h.qty_kg, lo: null as number | null, hi: null as number | null, f: false })), ...forecast.map((f) => ({ week: f.week, v: f.p50, lo: f.p10, hi: f.p90, f: true }))];
  if (!items.length) return null;
  const max = Math.max(1, ...items.map((i) => i.hi ?? i.v)) * 1.1;
  const bw = (W - PAD.l - PAD.r) / items.length;
  const y = (v: number) => H - PAD.b - (v / max) * (H - PAD.t - PAD.b);
  return (
    <figure className="flex flex-col gap-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Quantités déposées par semaine puis prévision">
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(f * max)} y2={y(f * max)} stroke="var(--grid-line)" />
            <text x={PAD.l - 6} y={y(f * max) + 4} textAnchor="end" fontSize="10" fill="var(--text-3)">{fmtQty(f * max)}</text>
          </g>
        ))}
        {items.map((it, i) => {
          const x0 = PAD.l + i * bw;
          return (
            <g key={it.week}>
              <rect x={x0 + bw * 0.15} y={y(it.v)} width={bw * 0.7} height={Math.max(0, H - PAD.b - y(it.v))} fill={it.f ? "var(--info)" : "var(--accent-sell)"} fillOpacity={it.f ? 0.45 : 0.8}>
                <title>{`${dayLabel(it.week)} : ${fmtQty(it.v)}${it.f ? ` (prévision : cas prudent ${fmtQty(it.lo ?? 0)}, cas favorable ${fmtQty(it.hi ?? 0)})` : ""}`}</title>
              </rect>
              {it.f && it.hi != null && <line x1={x0 + bw / 2} x2={x0 + bw / 2} y1={y(it.hi)} y2={y(it.lo ?? 0)} stroke="var(--text-2)" strokeWidth="1" />}
            </g>
          );
        })}
        {forecast.length > 0 && <line x1={PAD.l + history.length * bw} x2={PAD.l + history.length * bw} y1={PAD.t} y2={H - PAD.b} stroke="var(--text-3)" strokeDasharray="4 3" />}
        <text x={PAD.l} y={H - 8} fontSize="10" fill="var(--text-3)">{dayLabel(items[0].week)}</text>
        <text x={W - PAD.r} y={H - 8} textAnchor="end" fontSize="10" fill="var(--text-3)">{dayLabel(items.at(-1)!.week)}</text>
      </svg>
      <figcaption className="flex flex-wrap gap-4 text-xs text-text-2">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-accent-sell" />Déposé</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-info/50" />Prévu (cas probable ; trait : du cas prudent au cas favorable)</span>
      </figcaption>
    </figure>
  );
}

/** Jauge de probabilité de couverture. */
export function Gauge({ value, target }: { value: number; target: number }) {
  const color = value >= target ? "var(--success)" : value >= 0.7 ? "var(--warning)" : "var(--danger)";
  const r = 40;
  return (
    <div className="relative inline-grid h-24 w-24 place-items-center" role="img" aria-label={`Probabilité de couverture : environ ${Math.round(value * 100)} %`}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--line)" strokeWidth="9" />
        <circle cx="50" cy="50" r={r} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" pathLength={1} strokeDasharray={`${Math.max(0, Math.min(1, value))} 1`} />
      </svg>
      <span className="relative font-display text-xl font-semibold">{Math.round(value * 100)} %</span>
    </div>
  );
}

/** Répartition de la couverture par source (anneau) + indice de concentration. */
export function SharesDonut({ shares, order }: { shares: { id: string; label: string; share: number }[]; order: string[] }) {
  const r = 40;
  const offsets = shares.map((_, k) => shares.slice(0, k).reduce((a, x) => a + x.share, 0));
  // Même couleur que dans le graphique de couverture (ordre des séries empilées).
  const color = (id: string, k: number) => SERIES_COLORS[(order.indexOf(id) >= 0 ? order.indexOf(id) : k) % SERIES_COLORS.length];
  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 100 100" className="h-24 w-24 -rotate-90" role="img" aria-label="Répartition de la couverture par source">
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--line)" strokeWidth="12" />
        {shares.map((s, k) => (
          <circle key={s.id} cx="50" cy="50" r={r} fill="none" stroke={color(s.id, k)} strokeWidth="12" pathLength={1} strokeDasharray={`${s.share} 1`} strokeDashoffset={-offsets[k]} />
        ))}
      </svg>
      <ul className="flex flex-col gap-1 text-sm">
        {shares.map((s, k) => (
          <li key={s.id} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: color(s.id, k) }} />{s.label} — {Math.round(s.share * 100)} %</li>
        ))}
      </ul>
    </div>
  );
}
