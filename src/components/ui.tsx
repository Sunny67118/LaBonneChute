/**
 * Kit d'interface (inspiré de shadcn/ui, écrit à la main : composants accessibles, sans dépendance).
 * Gros boutons, contrastes AA, focus visible.
 */
import Link from "next/link";
import clsx from "clsx";
import type { ComponentProps, ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "green";
const variants: Record<Variant, string> = {
  primary: "bg-orange text-white hover:brightness-110",
  green: "bg-green text-white hover:brightness-110",
  secondary: "bg-surface text-foreground border border-border hover:bg-background",
  ghost: "text-foreground hover:bg-background",
  danger: "bg-danger text-white hover:brightness-110",
};
const btnBase =
  "inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50 disabled:pointer-events-none min-h-11";

export function Button({ variant = "primary", className, ...p }: ComponentProps<"button"> & { variant?: Variant }) {
  return <button className={clsx(btnBase, variants[variant], className)} {...p} />;
}

export function ButtonLink({ variant = "primary", className, ...p }: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={clsx(btnBase, variants[variant], className)} {...p} />;
}

export function Card({ className, ...p }: ComponentProps<"div">) {
  return <div className={clsx("rounded-xl border border-border bg-surface p-5 shadow-sm", className)} {...p} />;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Field({ label, hint, children, htmlFor }: { label: string; hint?: ReactNode; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-semibold">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

const inputCls =
  "w-full rounded-lg border border-border bg-surface px-3 py-2.5 text-base text-foreground placeholder:text-muted focus:border-orange min-h-11";

export function Input({ className, ...p }: ComponentProps<"input">) {
  return <input className={clsx(inputCls, className)} {...p} />;
}
export function Textarea({ className, ...p }: ComponentProps<"textarea">) {
  return <textarea className={clsx(inputCls, "min-h-24", className)} {...p} />;
}
export function Select({ className, ...p }: ComponentProps<"select">) {
  return <select className={clsx(inputCls, className)} {...p} />;
}

type Tone = "neutral" | "green" | "orange" | "red" | "steel";
const tones: Record<Tone, string> = {
  neutral: "bg-background text-muted border-border",
  green: "bg-green-soft text-green border-green/30",
  orange: "bg-orange-soft text-orange border-orange/30",
  red: "bg-danger/10 text-danger border-danger/30",
  steel: "bg-steel text-white border-steel",
};
export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={clsx("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold", tones[tone], className)}>{children}</span>;
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 text-2xl font-bold">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </Card>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <Card className="flex flex-col items-center gap-3 py-10 text-center">
      <div aria-hidden className="text-4xl">🔩</div>
      <p className="text-lg font-semibold">{title}</p>
      {children && <div className="max-w-md text-sm text-muted">{children}</div>}
      {action}
    </Card>
  );
}

export function Alert({ tone = "orange", children }: { tone?: "orange" | "green" | "red"; children: ReactNode }) {
  const c = tone === "green" ? "bg-green-soft border-green/40" : tone === "red" ? "bg-danger/10 border-danger/40" : "bg-orange-soft border-orange/40";
  return (
    <div role={tone === "red" ? "alert" : "status"} className={clsx("rounded-lg border px-4 py-3 text-sm", c)}>
      {children}
    </div>
  );
}

export function Table({ head, rows, empty = "Aucune donnée." }: { head: ReactNode[]; rows: ReactNode[][]; empty?: string }) {
  if (rows.length === 0) return <p className="py-6 text-center text-sm text-muted">{empty}</p>;
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-surface">
      <table className="w-full text-left text-sm">
        <thead className="bg-background text-xs uppercase text-muted">
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col" className="px-3 py-2.5 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-border align-top">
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

/** Message flash transmis par ?ok= / ?erreur= après une action serveur. */
export function Flash({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const ok = typeof sp.ok === "string" ? sp.ok : null;
  const err = typeof sp.erreur === "string" ? sp.erreur : null;
  if (!ok && !err) return null;
  return <div className="mb-4">{err ? <Alert tone="red">{err}</Alert> : <Alert tone="green">{ok}</Alert>}</div>;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx("skeleton h-4", className)} aria-hidden />;
}
