import { notFound } from "next/navigation";
import { getPublicProfile } from "@/server/profiles";
import { searchCatalog } from "@/server/lots";
import { ProfileView } from "@/components/profile/profile-view";
import { LotCard } from "@/components/lot-card";
import { Card } from "@/components/ui";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const p = await getPublicProfile((await params).id);
  return { title: p ? p.name : "Organisation introuvable" };
}

/** Profil public d'une organisation : informations publiques uniquement, lots en ligne. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await getPublicProfile(id);
  if (!p) notFound();
  const lots = p.canSell ? (await searchCatalog(null, {}, undefined, {})).filter((l) => l.seller_org_id === id).slice(0, 12) : [];
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wider text-accent">Profil</p>
        <h1 className="font-display text-3xl font-bold">{p.name}</h1>
      </header>
      <Card><ProfileView p={p} /></Card>
      {p.canSell && (
        <section className="flex flex-col gap-3" aria-labelledby="lots-en-ligne">
          <h2 id="lots-en-ligne" className="font-display text-xl font-bold">Lots en ligne ({lots.length})</h2>
          {lots.length === 0 ? (
            <p className="text-sm text-text-2">Aucun lot en ligne pour le moment.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {lots.map((l) => (
                <LotCard key={l.id} href={`/catalogue/${l.id}`} lot={{ ...l, verified: p.verified }} />
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
