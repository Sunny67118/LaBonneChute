import Link from "next/link";
import { requireOrg } from "@/server/auth";
import { getEntitlements } from "@/server/entitlements";
import { Alert, ButtonLink, Flash, PageHeader } from "@/components/ui";
import { ApiPanel } from "@/components/declare/api-panel";

export const metadata = { title: "API & webhooks" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireOrg();
  const allowed = (await getEntitlements(ctx.org)).canApiErp;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow="Vendre" title="API & webhooks" subtitle="Formule Connecté : vos lots sont créés automatiquement depuis votre ERP / MES." actions={<ButtonLink href="/app/vendre/declarer?mode=api" variant="secondary">Ouvrir dans « Déclarer »</ButtonLink>} />
      <Flash sp={sp} />
      {!allowed && <Alert>L&apos;API et les webhooks sont inclus dans la formule Connecté. <Link className="underline" href="/app/vendre/declarer?mode=api">Passer à Connecté</Link></Alert>}
      <ApiPanel orgId={ctx.org.id} allowed={allowed} />
    </div>
  );
}
