import { requireOrg } from "@/server/auth";
import { Flash, PageHeader } from "@/components/ui";
import { TxList } from "@/components/tx-list";

export const metadata = { title: "Mes achats" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireOrg();
  return (
    <div>
      <PageHeader eyebrow="Acheter" title="Mes achats" subtitle="Paiement sécurisé : les fonds ne sont libérés qu'après votre pesée." />
      <Flash sp={sp} />
      <TxList orgId={ctx.org.id} role="buyer" filter={sp.f === "en_cours" || sp.f === "terminees" ? sp.f : undefined} />
    </div>
  );
}
