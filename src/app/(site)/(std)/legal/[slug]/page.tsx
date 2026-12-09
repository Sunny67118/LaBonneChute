import { notFound } from "next/navigation";
import { getDb } from "@/server/db";
import { Alert, Card, PageHeader } from "@/components/ui";
import { LEGAL_BANNER } from "@/server/legal-texts";
import { dateFr } from "@/lib/format";

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const db = await getDb();
  const t = await db.one<{ title: string; body: string; updated_at: string }>("select title, body, updated_at from legal_texts where slug = $1", [slug]);
  if (!t) notFound();
  return (
    <div className="max-w-3xl">
      <PageHeader title={t.title} subtitle={`Mis à jour le ${dateFr(t.updated_at)}`} />
      <Alert>{LEGAL_BANNER}</Alert>
      <Card className="mt-4 whitespace-pre-line text-sm leading-relaxed">{t.body}</Card>
    </div>
  );
}
