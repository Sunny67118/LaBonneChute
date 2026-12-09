import { redirect } from "next/navigation";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = new URLSearchParams(Object.entries(await searchParams).filter(([, v]) => v != null) as [string, string][]);
  redirect(`/compte/securite${sp.size ? `?${sp}` : ""}`);
}
