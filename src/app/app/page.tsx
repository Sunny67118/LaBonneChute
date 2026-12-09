import { redirect } from "next/navigation";
import { defaultMode, requireOrg } from "@/server/auth";

/** /app → tableau de bord du dernier mode utilisé (préférence mémorisée). */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const ctx = await requireOrg();
  const sp = await searchParams;
  const qs = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string")).toString();
  redirect(`${defaultMode(ctx.user, ctx.org) === "buy" ? "/app/acheter" : "/app/vendre"}${qs ? `?${qs}` : ""}`);
}
