import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getDb } from "@/server/db";
import { EmptyState, ButtonLink } from "./ui";
import { TxStatusBadge } from "./status-badges";
import { MaterialArt } from "./material-art";
import { dateFr, eur, weight } from "@/lib/format";
import { txSteps } from "@/lib/tx-steps";
import type { TxStatus } from "@/lib/lot-status";

/** Liste des achats / ventes : une carte par transaction avec sa progression. */
export async function TxList({ orgId, role, filter }: { orgId: string; role: "buyer" | "seller"; filter?: "en_cours" | "terminees" }) {
  const db = await getDb();
  const rows = await db.query<{ id: string; reference: string; title: string; status: TxStatus; buyer_total_cents: string; seller_net_cents: string; created_at: string; estimated_weight_kg: string; logistics: string; material: string; form: string | null; counterpart: string }>(
    `select t.*, l.title, l.estimated_weight_kg, l.material, l.form, c.name as counterpart
     from transactions t join lots l on l.id = t.lot_id
     join organizations c on c.id = ${role === "buyer" ? "t.seller_org_id" : "t.buyer_org_id"}
     where ${role === "buyer" ? "t.buyer_org_id" : "t.seller_org_id"} = $1 order by t.created_at desc`,
    [orgId],
  );
  const done = (s: string) => ["libere", "annule", "rembourse", "rembourse_partiel"].includes(s);
  const list = filter === "en_cours" ? rows.filter((r) => !done(r.status)) : filter === "terminees" ? rows.filter((r) => done(r.status)) : rows;
  const base = role === "buyer" ? "/app/acheter/achats" : "/app/vendre/ventes";
  if (rows.length === 0)
    return (
      <EmptyState
        title={role === "buyer" ? "Aucun achat pour l'instant" : "Aucune vente pour l'instant"}
        action={<ButtonLink href={role === "buyer" ? "/app/acheter/catalogue" : "/app/vendre/declarer"}>{role === "buyer" ? "Parcourir le catalogue" : "Déclarer des chutes"}</ButtonLink>}
      >
        {role === "buyer" ? "Parcourez le catalogue ou créez une alerte." : "Publiez un lot : les acheteurs proches sont prévenus automatiquement."}
      </EmptyState>
    );
  return (
    <div className="flex flex-col gap-4">
      <nav className="flex gap-2 text-sm" aria-label="Filtrer">
        {([["", "Toutes", rows.length], ["en_cours", "En cours", rows.filter((r) => !done(r.status)).length], ["terminees", "Terminées", rows.filter((r) => done(r.status)).length]] as const).map(([k, label, n]) => (
          <Link
            key={k}
            href={k ? `${base}?f=${k}` : base}
            aria-current={(filter ?? "") === k ? "page" : undefined}
            className="rounded-full border border-line px-3 py-1 text-text-2 hover:border-line-strong aria-[current=page]:border-accent aria-[current=page]:text-accent"
          >
            {label} <span className="tabular text-text-3">{n}</span>
          </Link>
        ))}
      </nav>
      {list.length === 0 && <p className="text-sm text-text-2">Rien dans cette catégorie.</p>}
      <ul className="stagger grid gap-3">
        {list.map((r) => {
          const st = txSteps(r.status, r.logistics);
          return (
            <li key={r.id}>
              <Link href={`${base}/${r.id}`} className="lift group grid grid-cols-[64px_1fr_auto] items-center gap-4 rounded-2xl border border-line bg-bg-2 p-3 hover:border-line-strong sm:grid-cols-[80px_1fr_auto_auto]">
                <MaterialArt material={r.material} form={r.form ?? undefined} seed={r.id} className="h-16 w-16 rounded-xl sm:h-20 sm:w-20" />
                <div className="min-w-0">
                  <p className="truncate font-semibold">{r.title}</p>
                  <p className="text-xs text-text-2">
                    {r.counterpart} · {weight(r.estimated_weight_kg)} · {r.logistics === "enlevement" ? "Enlèvement" : "Livraison"} · {dateFr(r.created_at)}
                  </p>
                  <div className="mt-2 flex items-center gap-2">
                    <div className="flex flex-1 gap-1" aria-label={`Étape ${Math.min(st.current + 1, st.steps.length)} sur ${st.steps.length}`}>
                      {st.steps.map((s, i) => (
                        <span key={s} className={`h-1.5 flex-1 rounded-full ${i < st.current ? "bg-accent" : i === st.current ? "bg-accent/40" : "bg-bg-3"}`} />
                      ))}
                    </div>
                    <TxStatusBadge status={r.status} />
                  </div>
                </div>
                <p className="tabular hidden text-right font-display text-lg font-semibold sm:block">
                  {eur(role === "buyer" ? r.buyer_total_cents : r.seller_net_cents)}
                  <span className="block text-xs font-normal text-text-3">{role === "buyer" ? "payé" : "net"}</span>
                </p>
                <ArrowRight aria-hidden className="h-4 w-4 text-text-3 transition-transform group-hover:translate-x-1" />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
