import Link from "next/link";
import clsx from "clsx";
import { AlertTriangle, BadgeCheck, Bell, CheckCheck, CreditCard, FileText, Handshake, MessagesSquare, PackageCheck, Search, Timer, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { requireOrg } from "@/server/auth";
import { getDb } from "@/server/db";
import { Button, EmptyState, PageHeader } from "@/components/ui";
import { dateFr } from "@/lib/format";
import { markAllReadAction } from "@/app/actions/misc";

export const metadata = { title: "Notifications" };

type Row = { id: string; kind: string; title: string; body: string | null; link: string | null; created_at: string; read_at: string | null; scope: "sell" | "buy" | "system" };

const ICONS: Record<string, LucideIcon> = {
  message: MessagesSquare,
  "tx.paid": CreditCard,
  "lot.sold": Handshake,
  "payment.released": Wallet,
  "tx.closed": PackageCheck,
  "lot.expired": Timer,
  "dispute.opened": AlertTriangle,
  "dispute.resolved": BadgeCheck,
  "matching.suggestion": Search,
  "org.verified": BadgeCheck,
  subscription: FileText,
};

const FILTERS = [
  { k: "", label: "Tout" },
  { k: "sell", label: "Vendre" },
  { k: "buy", label: "Acheter" },
  { k: "system", label: "Système" },
  { k: "non-lues", label: "Non lues" },
] as const;

function bucket(d: Date, now: Date) {
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = (day(now) - day(d)) / 86400000;
  if (diff < 1) return "Aujourd'hui";
  if (diff < 2) return "Hier";
  if (diff < 7) return "Cette semaine";
  return "Plus ancien";
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireOrg();
  const db = await getDb();
  const all = await db.query<Row>("select * from notifications where organization_id = $1 order by created_at desc limit 200", [ctx.org.id]);
  const f = FILTERS.some((x) => x.k === sp.f) ? (sp.f as string) : "";
  const rows = all.filter((n) => (f === "" ? true : f === "non-lues" ? !n.read_at : n.scope === f));
  const count = (k: string) => (k === "" ? all.length : k === "non-lues" ? all.filter((n) => !n.read_at).length : all.filter((n) => n.scope === k).length);
  const now = new Date();
  const groups: { label: string; items: Row[] }[] = [];
  for (const n of rows) {
    const label = bucket(new Date(n.created_at), now);
    const g = groups.find((x) => x.label === label);
    if (g) g.items.push(n);
    else groups.push({ label, items: [n] });
  }
  const visibleFilters = FILTERS.filter((x) => (x.k === "sell" ? ctx.org.can_sell : x.k === "buy" ? ctx.org.can_buy : true));

  return (
    <div className="max-w-3xl">
      <PageHeader
        eyebrow="Commun"
        title="Notifications"
        actions={
          <form action={markAllReadAction}>
            <Button variant="secondary"><CheckCheck aria-hidden className="h-4 w-4" /> Tout marquer comme lu</Button>
          </form>
        }
      />
      <nav className="mb-4 flex flex-wrap gap-2 text-sm" aria-label="Filtrer les notifications">
        {visibleFilters.map((x) => (
          <Link
            key={x.k}
            href={x.k ? `/app/notifications?f=${x.k}` : "/app/notifications"}
            aria-current={f === x.k ? "page" : undefined}
            className={clsx(
              "rounded-full border px-3 py-1 transition-colors",
              f === x.k ? "border-accent bg-accent/10 text-accent" : "border-line text-text-2 hover:border-line-strong",
              x.k === "sell" && f === x.k && "[--accent:var(--accent-sell)]",
              x.k === "buy" && f === x.k && "[--accent:var(--accent-buy)]",
            )}
          >
            {x.label} <span className="tabular text-text-3">{count(x.k)}</span>
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <EmptyState title={f ? "Rien dans ce filtre" : "Aucune notification"}>Vous serez prévenu ici des ventes, paiements, messages et alertes.</EmptyState>
      ) : (
        <div className="flex flex-col gap-5">
          {groups.map((g) => (
            <section key={g.label} aria-label={g.label}>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-text-3">{g.label}</h2>
              <div className="stagger divide-y divide-line overflow-hidden rounded-2xl border border-line bg-bg-2">
                {g.items.map((n) => {
                  const Icon = ICONS[n.kind] ?? Bell;
                  const tone = n.scope === "sell" ? "text-accent-sell bg-accent-sell/10" : n.scope === "buy" ? "text-accent-buy bg-accent-buy/10" : "text-text-2 bg-bg-3";
                  return (
                    <Link key={n.id} href={`/app/notifications/ouvrir/${n.id}`} prefetch={false} className={clsx("flex gap-3 p-4 transition-colors hover:bg-bg-3", !n.read_at && "bg-accent/5")}>
                      <span className={clsx("grid h-9 w-9 shrink-0 place-items-center rounded-lg", tone)}>
                        <Icon aria-hidden className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-start justify-between gap-3">
                          <span className={clsx(!n.read_at && "font-semibold")}>{n.title}</span>
                          {!n.read_at && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent" aria-label="Non lue" />}
                        </span>
                        {n.body && <span className="mt-0.5 line-clamp-2 block whitespace-pre-line text-sm text-text-2">{n.body}</span>}
                        <span className="tabular mt-1 block text-xs text-text-3">{dateFr(n.created_at, true)}</span>
                      </span>
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
