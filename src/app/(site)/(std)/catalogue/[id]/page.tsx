import { redirect } from "next/navigation";
import { getCtx } from "@/server/auth";
import { LotDetail } from "@/components/lot-detail";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await getCtx();
  // Connecté avec une organisation : la fiche s'ouvre dans l'espace (les liens d'e-mails restent valides).
  if (ctx?.org?.can_buy) {
    const qs = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string")).toString();
    redirect(`/app/acheter/catalogue/${id}${qs ? `?${qs}` : ""}`);
  }
  return <LotDetail id={id} ctx={ctx} sp={sp} basePath="/catalogue" />;
}
