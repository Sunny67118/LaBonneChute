import { requireOrg } from "@/server/auth";
import { LotDetail } from "@/components/lot-detail";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const ctx = await requireOrg();
  return <LotDetail id={id} ctx={ctx} sp={await searchParams} basePath="/app/acheter/catalogue" />;
}
