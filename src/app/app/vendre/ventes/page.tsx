import { requireOrg } from "@/server/auth";
import { Flash, PageHeader } from "@/components/ui";
import { TxList } from "@/components/tx-list";

export const metadata = { title: "Mes ventes" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireOrg();
  return (
    <div>
      <PageHeader eyebrow="Vendre" title="Ventes et paiements" subtitle="Suivez chaque vente jusqu'au virement." />
      <Flash sp={sp} />
      <TxList orgId={ctx.org.id} role="seller" filter={sp.f === "en_cours" || sp.f === "terminees" ? sp.f : undefined} />
    </div>
  );
}
