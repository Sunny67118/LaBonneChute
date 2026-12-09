import Link from "next/link";
import { requireOrg } from "@/server/auth";
import { getDb } from "@/server/db";
import { impactLines } from "@/server/impact-service";
import { Alert, ButtonLink, Card, PageHeader, Stat } from "@/components/ui";
import { dateFr, eur, num } from "@/lib/format";

export const metadata = { title: "Tableau de bord" };

export default async function Page() {
  const ctx = await requireOrg();
  const org = ctx.org;
  const db = await getDb();
  const [lots, sales, buys, notifs, impact] = await Promise.all([
    db.one<{ live: number; drafts: number }>("select count(*) filter (where status = 'publie')::int as live, count(*) filter (where status = 'brouillon')::int as drafts from lots where seller_org_id = $1", [org.id]),
    db.one<{ n: number; net: string; pending: string }>(
      "select count(*)::int as n, coalesce(sum(seller_net_cents) filter (where status in ('libere','rembourse_partiel')),0) as net, coalesce(sum(seller_net_cents) filter (where status in ('paye','a_retirer','livre','receptionne','litige')),0) as pending from transactions where seller_org_id = $1 and status <> 'annule'",
      [org.id],
    ),
    db.one<{ n: number; open: number }>("select count(*)::int as n, count(*) filter (where status in ('paye','a_retirer','livre'))::int as open from transactions where buyer_org_id = $1 and status <> 'annule'", [org.id]),
    db.query<{ id: string; title: string; body: string | null; link: string | null; created_at: string; read_at: string | null }>("select * from notifications where organization_id = $1 order by created_at desc limit 6", [org.id]),
    impactLines({ orgId: org.id, role: "any" }),
  ]);
  return (
    <div>
      <PageHeader
        title={`Bonjour ${ctx.user.full_name?.split(" ")[0] ?? ""}`}
        subtitle={org.name}
        actions={<>{org.can_sell && <ButtonLink href="/declarer">📷 Déclarer une chute</ButtonLink>}{org.can_buy && <ButtonLink href="/catalogue" variant="green">Trouver de la matière</ButtonLink>}</>}
      />
      {org.verification_status !== "verified" && <div className="mb-4"><Alert>Vérification de votre entreprise en cours par l&apos;équipe (SIRET non confirmé automatiquement). Le badge « vérifié » apparaîtra ensuite.</Alert></div>}
      {org.can_sell && !org.stripe_onboarded && <div className="mb-4"><Alert>Pour recevoir vos paiements, <Link href="/parametres" className="font-semibold underline">activez votre compte de paiement</Link> (2 minutes, géré par Stripe).</Alert></div>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {org.can_sell && <Stat label="Lots en ligne" value={lots?.live ?? 0} hint={`${lots?.drafts ?? 0} brouillon(s)`} />}
        {org.can_sell && <Stat label="Encaissé" value={eur(sales?.net, { decimals: false })} hint={`${eur(sales?.pending, { decimals: false })} en attente de réception`} />}
        {org.can_buy && <Stat label="Achats" value={buys?.n ?? 0} hint={`${buys?.open ?? 0} en cours`} />}
        <Stat label="Matière réutilisée" value={`${num(impact.impact.tonnesReused, 2)} t`} hint={impact.impact.co2AvoidedKg == null ? "CO2 non calculé (facteurs à renseigner)" : `${num(impact.impact.co2AvoidedKg)} kg CO2e évités`} />
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="flex items-center justify-between"><h2 className="font-bold">Dernières notifications</h2><Link href="/notifications" className="text-sm underline">Tout voir</Link></div>
          <ul className="mt-3 divide-y divide-border">
            {notifs.length === 0 && <li className="py-3 text-sm text-muted">Rien de neuf.</li>}
            {notifs.map((n) => (
              <li key={n.id} className="py-2.5">
                <Link href={n.link ?? "/notifications"} className={`block ${n.read_at ? "" : "font-semibold"}`}>{n.title}</Link>
                <p className="text-xs text-muted">{dateFr(n.created_at, true)}</p>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <h2 className="font-bold">Raccourcis</h2>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {org.can_sell && <ButtonLink href="/lots" variant="secondary">Mes lots</ButtonLink>}
            {org.can_sell && <ButtonLink href="/ventes" variant="secondary">Mes ventes</ButtonLink>}
            {org.can_buy && <ButtonLink href="/alertes" variant="secondary">Mes alertes</ButtonLink>}
            {org.can_buy && <ButtonLink href="/achats" variant="secondary">Mes achats</ButtonLink>}
            <ButtonLink href="/documents" variant="secondary">Documents</ButtonLink>
            <ButtonLink href="/impact" variant="secondary">Certificat d&apos;impact</ButtonLink>
          </div>
        </Card>
      </div>
    </div>
  );
}
