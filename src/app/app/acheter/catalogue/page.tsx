import { requireOrg } from "@/server/auth";
import { PageHeader } from "@/components/ui";
import { CatalogueView } from "@/components/catalogue/catalogue-view";

export const metadata = { title: "Trouver de la matière" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireOrg();
  return (
    <div>
      <PageHeader eyebrow="Acheter" title="Trouver de la matière" subtitle="Lots publiés autour de votre atelier, triés par distance." />
      <CatalogueView sp={sp} ctx={ctx} basePath="/app/acheter/catalogue" />
    </div>
  );
}
