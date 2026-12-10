/**
 * Design system « Atelier de précision » — composants de base (serveur et client).
 * API stable (utilisée par toutes les pages, admin compris) ; le style suit les tokens de globals.css.
 * Documentation vivante : /design
 */
import Link from "next/link";
import clsx from "clsx";
import type { ComponentProps, ReactNode } from "react";
import { Check, CircleAlert, Info, TriangleAlert } from "lucide-react";
import { Sparkline } from "./charts";
import { Chuti } from "./chuti/chuti";
import { AskChuti } from "./chuti/ask-chuti";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "green" | "sell" | "buy";
const variants: Record<Variant, string> = {
  primary: "bg-accent text-on-accent shadow-[0_8px_24px_-10px_var(--accent)] hover:brightness-110",
  sell: "bg-accent-sell text-on-accent hover:brightness-110",
  buy: "bg-accent-buy text-on-accent hover:brightness-110",
  green: "bg-success text-on-accent hover:brightness-110",
  secondary: "bg-bg-2 text-text-1 border border-line hover:border-line-strong hover:bg-bg-3",
  ghost: "text-text-1 hover:bg-bg-3",
  danger: "bg-danger text-white hover:brightness-110",
};
const btnBase =
  "inline-flex select-none items-center justify-center gap-2 rounded-[12px] px-4 py-2.5 text-sm font-semibold transition-[transform,filter,background-color,border-color] duration-150 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 min-h-11";

export function Button({ variant = "primary", className, ...p }: ComponentProps<"button"> & { variant?: Variant }) {
  return <button className={clsx(btnBase, variants[variant], className)} {...p} />;
}

export function ButtonLink({ variant = "primary", className, ...p }: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={clsx(btnBase, variants[variant], className)} {...p} />;
}

export function Card({ className, ...p }: ComponentProps<"div">) {
  return <div className={clsx("rounded-[16px] border border-line bg-bg-2 elevated", !/(^|\s)p-/.test(className ?? "") && "p-5", className)} {...p} />;
}

export function PageHeader({ title, subtitle, actions, eyebrow }: { title: string; subtitle?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="rise mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && <p className="mb-1 text-xs font-semibold uppercase tracking-[0.14em] text-accent">{eyebrow}</p>}
        <h1 className="font-display text-2xl font-bold sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-text-2">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Field({ label, hint, children, htmlFor }: { label: string; hint?: ReactNode; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-semibold text-text-1">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-text-2">{hint}</p>}
    </div>
  );
}

const inputCls =
  "w-full rounded-[12px] border border-line bg-bg-1 px-3 py-2.5 text-base text-text-1 placeholder:text-text-3 transition-colors focus:border-accent focus:outline-none focus-visible:outline-2 focus-visible:outline-accent min-h-11 aria-[invalid=true]:border-danger";

export function Input({ className, ...p }: ComponentProps<"input">) {
  return <input className={clsx(inputCls, className)} {...p} />;
}
export function Textarea({ className, ...p }: ComponentProps<"textarea">) {
  return <textarea className={clsx(inputCls, "min-h-24", className)} {...p} />;
}
export function Select({ className, ...p }: ComponentProps<"select">) {
  return <select className={clsx(inputCls, className)} {...p} />;
}

type Tone = "neutral" | "green" | "orange" | "red" | "steel" | "accent" | "info" | "warning";
const tones: Record<Tone, string> = {
  neutral: "bg-bg-3 text-text-2 border-line",
  green: "bg-green-soft text-success border-success/30",
  orange: "bg-orange-soft text-accent-sell border-accent-sell/30",
  red: "bg-danger/10 text-danger border-danger/30",
  steel: "bg-bg-1 text-text-1 border-line-strong",
  accent: "bg-accent/12 text-accent border-accent/35",
  info: "bg-info/12 text-info border-info/30",
  warning: "bg-warning/12 text-warning border-warning/35",
};
export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={clsx("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold", tones[tone], className)}>{children}</span>;
}

/** Pastille de matière (couleur + libellé : jamais la couleur seule). */
export function MaterialDot({ material, label, className }: { material: string; label?: string; className?: string }) {
  return (
    <span className={clsx("inline-flex items-center gap-1.5 rounded-full border border-line bg-bg-1/80 px-2 py-0.5 text-xs font-semibold", className)}>
      <span aria-hidden className="h-2.5 w-2.5 rounded-full ring-2 ring-black/20" style={{ background: `var(--mat-${material}, var(--mat-autre))` }} />
      {label}
    </span>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-text-2">{label}</p>
      <p className="tabular mt-1 font-display text-2xl font-bold">{value}</p>
      {hint && <p className="mt-1 text-xs text-text-2">{hint}</p>}
    </Card>
  );
}

/** Carte KPI avec mini-courbe qui se trace (12 points). */
export function Kpi({ label, value, hint, series, tone = "accent", icon }: { label: string; value: ReactNode; hint?: ReactNode; series?: number[]; tone?: "accent" | "success"; icon?: ReactNode }) {
  return (
    <Card className="edge lift relative overflow-hidden p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-text-2">{label}</p>
        {icon && <span className={clsx("grid h-8 w-8 place-items-center rounded-lg", tone === "success" ? "bg-success/12 text-success" : "bg-accent/12 text-accent")}>{icon}</span>}
      </div>
      <p className={clsx("tabular mt-2 font-display text-2xl font-bold sm:text-3xl", tone === "success" && "text-success")}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-text-2">{hint}</p>}
      {series && series.length > 1 && <Sparkline values={series} color={tone === "success" ? "var(--success)" : "var(--accent)"} className="mt-3 h-10 w-full" />}
    </Card>
  );
}

/** Icône Lucide dans une pastille. */
export function IconBadge({ children, tone = "accent", className }: { children: ReactNode; tone?: "accent" | "success" | "warning" | "neutral"; className?: string }) {
  const c = { accent: "bg-accent/12 text-accent", success: "bg-success/12 text-success", warning: "bg-warning/12 text-warning", neutral: "bg-bg-3 text-text-2" }[tone];
  return <span className={clsx("grid h-10 w-10 shrink-0 place-items-center rounded-[12px]", c, className)}>{children}</span>;
}

/** État vide illustré (plan technique + pièce stylisée). */
/** `chuti` : question proposée à Chuti (le personnage remplace l'illustration et un bouton ouvre l'assistant). */
export function EmptyState({ title, children, action, chuti }: { title: string; children?: ReactNode; action?: ReactNode; chuti?: string }) {
  return (
    <Card className="blueprint flex flex-col items-center gap-3 py-12 text-center">
      {chuti ? <Chuti size={96} decorative /> : <svg aria-hidden viewBox="0 0 120 72" className="h-20 w-32 text-text-3">
        <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path className="draw" style={{ ["--len" as string]: 300 }} d="M14 56h92M20 56l8-26h64l8 26M34 30v-8h52v8" />
          <path className="draw" style={{ ["--len" as string]: 120 }} d="M44 22l6-10h20l6 10" stroke="var(--accent)" />
          <path d="M10 64h100" strokeDasharray="2 4" />
          <path d="M14 61v6M106 61v6" />
        </g>
      </svg>}
      <p className="font-display text-lg font-semibold">{title}</p>
      {children && <div className="max-w-md text-sm text-text-2">{children}</div>}
      {action}
      {chuti && <AskChuti question={chuti} />}
    </Card>
  );
}

export function Alert({ tone = "orange", children }: { tone?: "orange" | "green" | "red" | "info"; children: ReactNode }) {
  const c = {
    green: "bg-green-soft border-success/40",
    red: "bg-danger/10 border-danger/40",
    orange: "bg-warning/10 border-warning/40",
    info: "bg-info/10 border-info/40",
  }[tone];
  const Icon = { green: Check, red: CircleAlert, orange: TriangleAlert, info: Info }[tone];
  const iconColor = { green: "text-success", red: "text-danger", orange: "text-warning", info: "text-info" }[tone];
  return (
    <div role={tone === "red" ? "alert" : "status"} className={clsx("rise flex items-start gap-3 rounded-[12px] border px-4 py-3 text-sm", c)}>
      <Icon aria-hidden className={clsx("mt-0.5 h-4 w-4 shrink-0", iconColor)} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function Table({ head, rows, empty = "Aucune donnée." }: { head: ReactNode[]; rows: ReactNode[][]; empty?: string }) {
  if (rows.length === 0) return <p className="py-6 text-center text-sm text-text-2">{empty}</p>;
  return (
    <div className="overflow-x-auto rounded-[16px] border border-line bg-bg-2">
      <table className="w-full text-left text-sm">
        <thead className="bg-bg-1 text-xs uppercase tracking-wide text-text-2">
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col" className="px-3 py-2.5 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="tabular">
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-line align-top transition-colors hover:bg-bg-3/60">
              {r.map((c, j) => (
                <td key={j} className="px-3 py-2.5">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Message flash transmis par ?erreur= après une action serveur (reste affiché).
 * Les succès (?ok=) sont annoncés par un toast (composant Toaster du layout racine).
 */
export function Flash({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const err = typeof sp.erreur === "string" ? sp.erreur : null;
  if (!err) return null;
  return (
    <div className="shake mb-4">
      <Alert tone="red">{err}</Alert>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx("skeleton h-4", className)} aria-hidden />;
}

/** Stepper horizontal (étapes numérotées, étape courante mise en avant). */
export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="flex items-center gap-2" aria-label="Étapes">
      {steps.map((s, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={s} className="flex flex-1 items-center gap-2" aria-current={active ? "step" : undefined}>
            <span
              className={clsx(
                "tabular grid h-8 w-8 shrink-0 place-items-center rounded-full border text-sm font-bold transition-colors duration-300",
                done && "border-accent bg-accent text-on-accent",
                active && "border-accent text-accent pulse-once",
                !done && !active && "border-line text-text-3",
              )}
            >
              {done ? <Check className="h-4 w-4" aria-hidden /> : i + 1}
            </span>
            <span className={clsx("hidden text-sm sm:inline", active ? "font-semibold text-text-1" : "text-text-2")}>{s}</span>
            {i < steps.length - 1 && (
              <span aria-hidden className="relative h-0.5 flex-1 overflow-hidden rounded bg-line">
                <span className="absolute inset-y-0 left-0 bg-accent transition-[width] duration-500" style={{ width: done ? "100%" : "0%" }} />
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Timeline de statut (transaction) : l'étape en cours pulse, les étapes passées sont remplies. */
export function Timeline({ steps, current, failed }: { steps: { label: string; hint?: ReactNode }[]; current: number; failed?: boolean }) {
  return (
    <ol className="grid gap-0 sm:grid-cols-[repeat(var(--n),minmax(0,1fr))]" style={{ ["--n" as string]: steps.length }} aria-label="Avancement">
      {steps.map((s, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={s.label} className="relative flex gap-3 pb-5 sm:flex-col sm:items-start sm:pb-0" aria-current={active ? "step" : undefined}>
            {i < steps.length - 1 && (
              <span aria-hidden className="absolute left-[15px] top-8 h-[calc(100%-2rem)] w-0.5 overflow-hidden bg-line sm:left-8 sm:top-[15px] sm:h-0.5 sm:w-[calc(100%-2rem)]">
                <span className={clsx("absolute inset-0 origin-top bg-accent transition-transform duration-700 sm:origin-left", done ? "scale-100" : "scale-0")} />
              </span>
            )}
            <span
              className={clsx(
                "relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 text-xs font-bold",
                done && "border-accent bg-accent text-on-accent",
                active && !failed && "border-accent bg-bg-2 text-accent pulse-ring",
                active && failed && "border-danger bg-bg-2 text-danger",
                !done && !active && "border-line bg-bg-2 text-text-3",
              )}
            >
              {done ? <Check className="h-4 w-4" aria-hidden /> : i + 1}
            </span>
            <span className="sm:pr-2">
              <span className={clsx("block text-sm", active ? "font-semibold" : done ? "text-text-1" : "text-text-3")}>{s.label}</span>
              {s.hint && <span className="block text-xs text-text-2">{s.hint}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Section avec titre et action à droite. */
export function Section({ title, action, children, className }: { title: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={clsx("flex flex-col gap-3", className)}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-lg font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
