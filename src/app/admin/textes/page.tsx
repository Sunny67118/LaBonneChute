import { getDb } from "@/server/db";
import { Button, Card, Field, Flash, Input, PageHeader, Textarea } from "@/components/ui";
import { legalTextAction } from "@/app/actions/admin";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const rows = await (await getDb()).query<{ slug: string; title: string; body: string }>("select * from legal_texts order by slug");
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Textes légaux et modèles" subtitle="Modèles à faire valider par un juriste." />
      <Flash sp={sp} />
      {rows.map((t) => (
        <Card key={t.slug}>
          <form action={legalTextAction} className="flex flex-col gap-2">
            <input type="hidden" name="slug" value={t.slug} />
            <Field label={`/legal/${t.slug}`} htmlFor={`t-${t.slug}`}><Input id={`t-${t.slug}`} name="title" defaultValue={t.title} /></Field>
            <Textarea name="body" defaultValue={t.body} className="min-h-48 font-mono text-sm" aria-label={`Contenu ${t.slug}`} />
            <Button variant="secondary" className="self-start">Enregistrer</Button>
          </form>
        </Card>
      ))}
    </div>
  );
}
