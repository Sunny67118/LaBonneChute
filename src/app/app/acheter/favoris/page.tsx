import { requireOrg } from "@/server/auth";
import { PageHeader } from "@/components/ui";
import { CatalogueView } from "@/components/catalogue/catalogue-view";

export const metadata = { title: "Favoris" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireOrg();
  return (
    <div>
      <PageHeader eyebrow="Acheter" title="Favoris" subtitle="Les lots que vous surveillez (encore disponibles)." />
      <CatalogueView sp={sp} ctx={ctx} basePath="/app/acheter/catalogue" onlyFavorites />
    </div>
  );
}
