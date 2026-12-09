import { requireOrg } from "@/server/auth";
import { Alert, ButtonLink, Flash, PageHeader } from "@/components/ui";
import { DeclareFlow } from "@/components/declare-flow";
import { declareLotAction } from "@/app/actions/lots";

export const metadata = { title: "Déclarer une chute" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireOrg();
  if (!ctx.org.can_sell)
    return (
      <div className="max-w-xl">
        <PageHeader title="Déclarer une chute" />
        <Alert>Votre organisation n&apos;a pas le profil vendeur. Activez-le dans les paramètres.</Alert>
        <ButtonLink href="/app/compte" className="mt-3">Paramètres</ButtonLink>
      </div>
    );
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow="Vendre" title="Déclarer une chute" subtitle="Une photo, quelques clics. Vous validez toujours ce qui est proposé." />
      <Flash sp={sp} />
      {ctx.org.lat == null && <div className="mb-4"><Alert>Adresse non géolocalisée : complétez-la dans les paramètres pour pouvoir publier.</Alert></div>}
      <DeclareFlow action={declareLotAction} defaultAddress={ctx.org.address ?? ""} />
    </div>
  );
}
