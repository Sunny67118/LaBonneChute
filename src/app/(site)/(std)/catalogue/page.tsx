import { redirect } from "next/navigation";
import { getCtx } from "@/server/auth";
import { PageHeader } from "@/components/ui";
import { CatalogueView } from "@/components/catalogue/catalogue-view";

export const metadata = { title: "Catalogue" };

/** Catalogue public. Un utilisateur connecté qui peut acheter est envoyé dans son espace (même composant). */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await getCtx();
  if (ctx?.org?.can_buy) {
    const qs = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string")).toString();
    redirect(`/app/acheter/catalogue${qs ? `?${qs}` : ""}`);
  }
  return (
    <div>
      <PageHeader eyebrow="Bourse locale des chutes — Alsace" title="Trouver de la matière" subtitle="Chutes industrielles propres, à moins de 50 km, moins chères que le neuf." />
      <CatalogueView sp={sp} ctx={ctx} basePath="/catalogue" />
    </div>
  );
}
