import Link from "next/link";
import clsx from "clsx";
import { ArrowLeft, ExternalLink, MessagesSquare } from "lucide-react";
import { requireOrg } from "@/server/auth";
import { getDb } from "@/server/db";
import { Badge, Card, EmptyState, Flash, PageHeader } from "@/components/ui";
import { MaterialArt } from "@/components/material-art";
import { MessageThread } from "@/components/message-thread";
import { dateFr } from "@/lib/format";

export const metadata = { title: "Messages" };

type ThreadRow = {
  lot_id: string;
  buyer_org_id: string;
  title: string;
  material: string;
  form: string | null;
  seller_org_id: string;
  counterpart: string;
  last_body: string;
  last_at: string;
  last_sender: string;
  n: number;
};

/** Messagerie : fils regroupés par lot (un fil = un lot × un acheteur), conversation à droite. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireOrg();
  const db = await getDb();
  const threads = await db.query<ThreadRow>(
    `with t as (
       select m.lot_id, m.thread_buyer_org_id as buyer_org_id, count(*)::int as n, max(m.created_at) as last_at
       from messages m join lots l on l.id = m.lot_id
       where l.seller_org_id = $1 or m.thread_buyer_org_id = $1
       group by 1, 2
     )
     select t.lot_id, t.buyer_org_id, t.n, t.last_at, l.title, l.material, l.form, l.seller_org_id,
            c.name as counterpart, lm.body as last_body, lm.sender_org_id as last_sender
     from t join lots l on l.id = t.lot_id
     join organizations c on c.id = case when l.seller_org_id = $1 then t.buyer_org_id else l.seller_org_id end
     join lateral (select body, sender_org_id from messages where lot_id = t.lot_id and thread_buyer_org_id = t.buyer_org_id order by created_at desc limit 1) lm on true
     order by t.last_at desc`,
    [ctx.org.id],
  );
  const [selLot, selBuyer] = (sp.fil ?? "").split(":");
  const current = threads.find((t) => t.lot_id === selLot && t.buyer_org_id === selBuyer) ?? (sp.fil ? null : threads[0] ?? null);

  // Regroupement par lot, dans l'ordre d'activité
  const groups: { lot: ThreadRow; items: ThreadRow[] }[] = [];
  for (const t of threads) {
    const g = groups.find((x) => x.lot.lot_id === t.lot_id);
    if (g) g.items.push(t);
    else groups.push({ lot: t, items: [t] });
  }

  if (threads.length === 0)
    return (
      <div>
        <PageHeader eyebrow="Commun" title="Messages" />
        <EmptyState title="Aucune conversation">Les questions des acheteurs et vos échanges avec les vendeurs apparaîtront ici, regroupés par lot.</EmptyState>
      </div>
    );

  const href = (t: ThreadRow) => `/app/messages?fil=${t.lot_id}:${t.buyer_org_id}`;
  return (
    <div>
      <PageHeader eyebrow="Commun" title="Messages" subtitle="Regroupés par lot. Les coordonnées sont masquées jusqu'au paiement." />
      <Flash sp={sp} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <nav aria-label="Conversations" className={clsx("flex flex-col gap-3", current && sp.fil && "hidden lg:flex")}>
          {groups.map((g) => (
            <Card key={g.lot.lot_id} className="p-0">
              <div className="flex items-center gap-3 border-b border-line p-3">
                <MaterialArt material={g.lot.material} form={g.lot.form} seed={g.lot.lot_id} className="h-10 w-10 rounded-lg" />
                <p className="min-w-0 flex-1 truncate text-sm font-semibold">{g.lot.title}</p>
                <Badge tone={g.lot.seller_org_id === ctx.org.id ? "orange" : "green"}>{g.lot.seller_org_id === ctx.org.id ? "Vente" : "Achat"}</Badge>
              </div>
              <ul>
                {g.items.map((t) => {
                  const active = current?.lot_id === t.lot_id && current?.buyer_org_id === t.buyer_org_id;
                  const fromThem = t.last_sender !== ctx.org.id;
                  return (
                    <li key={t.buyer_org_id}>
                      <Link href={href(t)} aria-current={active ? "page" : undefined} className={clsx("flex gap-3 px-3 py-2.5 text-sm transition-colors", active ? "bg-accent/10" : "hover:bg-bg-3")}>
                        <span className={clsx("mt-1.5 h-2 w-2 shrink-0 rounded-full", fromThem ? "bg-accent" : "bg-transparent")} aria-label={fromThem ? "Dernier message reçu" : undefined} />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline justify-between gap-2">
                            <span className={clsx("truncate", fromThem && "font-semibold")}>{t.counterpart}</span>
                            <span className="tabular shrink-0 text-xs text-text-3">{dateFr(t.last_at)}</span>
                          </span>
                          <span className="block truncate text-xs text-text-2">{t.last_sender === ctx.org.id && "Vous : "}{t.last_body}</span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </Card>
          ))}
        </nav>

        {current ? (
          <Card className="flex min-h-[60vh] flex-col gap-4 lg:sticky lg:top-20">
            <div className="flex items-center gap-3 border-b border-line pb-3">
              <Link href="/app/messages" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-bg-3 lg:hidden" aria-label="Retour aux conversations">
                <ArrowLeft aria-hidden className="h-4 w-4" />
              </Link>
              <MaterialArt material={current.material} form={current.form} seed={current.lot_id} className="h-12 w-12 rounded-lg" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{current.counterpart}</p>
                <p className="truncate text-sm text-text-2">{current.title}</p>
              </div>
              <Link
                href={current.seller_org_id === ctx.org.id ? `/app/vendre/lots/${current.lot_id}` : `/catalogue/${current.lot_id}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-sm hover:border-line-strong"
              >
                <ExternalLink aria-hidden className="h-4 w-4" /> Voir le lot
              </Link>
            </div>
            <MessageThread lotId={current.lot_id} buyerOrgId={current.buyer_org_id} viewerOrgId={ctx.org.id} back={href(current)} />
          </Card>
        ) : (
          <Card className="hidden min-h-[60vh] place-items-center text-sm text-text-2 lg:grid">
            <span className="flex items-center gap-2"><MessagesSquare aria-hidden className="h-5 w-5" /> Sélectionnez une conversation.</span>
          </Card>
        )}
      </div>
    </div>
  );
}
