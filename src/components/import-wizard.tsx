"use client";
import Link from "next/link";
import { Check, FileSpreadsheet } from "lucide-react";
import { useState } from "react";
import { Alert, Button, Card, Field, Select, Table } from "./ui";
import { AskChuti, suggestChuti } from "./chuti/ask-chuti";

type Mapping = Record<string, string | undefined>;
interface Result { line: number; ok: boolean; errors: string[]; warnings?: string[] }

export function ImportWizard({ fields }: { fields: { key: string; label: string; required?: boolean }[] }) {
  const [data, setData] = useState<{ filename: string; headers: string[]; rows: Record<string, string>[] } | null>(null);
  const [mapping, setMapping] = useState<Mapping>({});
  const [results, setResults] = useState<Result[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ imported: number; drafts?: number; errors: Result[] } | null>(null);
  const [busy, setBusy] = useState(false);

  async function upload(f: File) {
    setError(null); setDone(null); setResults(null); setBusy(true);
    const fd = new FormData(); fd.append("file", f);
    const r = await fetch("/api/import/parse", { method: "POST", body: fd });
    const d = await r.json(); setBusy(false);
    if (!r.ok) return setError(d.error);
    setData(d); setMapping(d.mapping); validate(d.rows, d.mapping);
  }
  async function validate(rows = data?.rows ?? [], m = mapping) {
    const r = await fetch("/api/import/validate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rows, mapping: m }) });
    const res: Result[] = (await r.json()).results;
    setResults(res);
    const nBad = res.filter((x) => !x.ok).length;
    // Erreurs répétées : suggestion proactive de Chuti (au plus une par session, refusable).
    if (nBad >= 3) suggestChuti(`${nBad} lignes en erreur : je peux vous aider à corriger le fichier.`, "Comment corriger les erreurs de mon import Excel ?");
  }
  async function commit(mode: "all_or_nothing" | "valid_only") {
    setBusy(true); setError(null);
    const r = await fetch("/api/import/commit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ filename: data!.filename, rows: data!.rows, mapping, mode }) });
    const d = await r.json(); setBusy(false);
    if (!r.ok) return setError(d.error);
    if (d.imported === 0 && d.errors.length) return setError(`Import annulé : ${d.errors.length} ligne(s) en erreur. Corrigez le fichier ou importez les lignes valides.`);
    setDone(d);
  }
  const bad = results?.filter((r) => !r.ok) ?? [];
  return (
    <div className="flex flex-col gap-4">
      {error && <Alert tone="red">{error} <AskChuti question={`Mon import Excel échoue : ${error.slice(0, 200)}`} topic="Erreur d'import" step="import-erreur" compact className="ml-1 align-middle" /></Alert>}
      {done && <Alert tone="green">{done.imported - (done.drafts ?? 0)} lot(s) importé(s) et publié(s). {(done.drafts ?? 0) > 0 && `${done.drafts} lot(s) enregistré(s) en brouillon à compléter (photo, champ obligatoire de la fiche ou déclaration de non-dangerosité manquants). `}{done.errors.length > 0 && `${done.errors.length} ligne(s) ignorée(s).`} <Link className="underline" href="/app/vendre/lots">Voir mes lots →</Link></Alert>}
      <Card>
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border p-8 text-center hover:border-orange"
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) upload(f); }}>
          <FileSpreadsheet aria-hidden className="h-10 w-10 text-accent" />
          <span className="font-semibold">Glissez votre fichier Excel / CSV ici ou cliquez</span>
          <span className="text-sm text-muted">.xlsx, .xls, .csv — 2 000 lignes max</span>
          <input type="file" accept=".xlsx,.xls,.csv" className="sr-only" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        </label>
        {busy && <div className="skeleton mt-3 h-6" />}
      </Card>
      {data && (
        <Card>
          <h2 className="mb-3 font-bold">Correspondance des colonnes ({data.rows.length} lignes — {data.filename})</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {fields.map((f) => (
              <Field key={f.key} label={`${f.label}${f.required ? " *" : ""}`} htmlFor={`map-${f.key}`}>
                <Select id={`map-${f.key}`} value={mapping[f.key] ?? ""} onChange={(e) => { const m = { ...mapping, [f.key]: e.target.value || undefined }; setMapping(m); validate(data.rows, m); }}>
                  <option value="">— ignorer —</option>
                  {data.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                </Select>
              </Field>
            ))}
          </div>
        </Card>
      )}
      {data && results && (
        <Card>
          <h2 className="mb-2 font-bold">Aperçu : {results.length - bad.length} ligne(s) valide(s), {bad.length} en erreur</h2>
          <Table head={["Ligne", ...data.headers.slice(0, 6), "Résultat"]} rows={data.rows.slice(0, 50).map((r, i) => [results[i]?.line, ...data.headers.slice(0, 6).map((h) => r[h]), results[i]?.ok ? (results[i]?.warnings?.length ? <span key="w" className="text-warning">{results[i]!.warnings!.join(" ; ")}</span> : <Check key="o" aria-label="importée" className="h-4 w-4 text-success" />) : <span key="e" className="text-danger">{results[i]?.errors.join(" ; ")}</span>])} />
          {data.rows.length > 50 && <p className="mt-2 text-xs text-muted">Aperçu des 50 premières lignes.</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={() => commit("all_or_nothing")} disabled={busy || bad.length > 0}>Tout importer et publier</Button>
            <Button variant="secondary" onClick={() => commit("valid_only")} disabled={busy || results.length === bad.length}>Importer seulement les {results.length - bad.length} lignes valides</Button>
          </div>
        </Card>
      )}
    </div>
  );
}
