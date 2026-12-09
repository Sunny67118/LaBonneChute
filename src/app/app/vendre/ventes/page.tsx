import { requireOrg } from "@/server/auth";
import { Flash, PageHeader } from "@/components/ui";
import { TxList } from "@/components/tx-list";

export const metadata = { title: "Mes ventes" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireOrg();
  return (
    <div>
      <PageHeader title="Mes ventes" />
      <Flash sp={sp} />
      <TxList orgId={ctx.org.id} role="seller" />
    </div>
  );
}
