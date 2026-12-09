"use client";
import { useEffect, useMemo, useState } from "react";
import { Alert, Badge, Button, Card, Field, Input, Select, Textarea } from "./ui";
import { CONDITIONS, FORMS, LEGAL_QUALIFICATIONS, MATERIALS, eur } from "@/lib/format";

interface Prediction {
  matiere: string;
  nuance_ou_essence: string | null;
  forme: string;
  etat: string;
  poids_estime_kg: { valeur: number; min: number; max: number };
  dimensions_estimees: string | null;
  confiance: number;
  avertissements: string[];
}
interface Suggestion {
  suggestedPerTonneCents: number | null;
  pricePerTonneCents: number | null;
  totalCents: number | null;
  warning: string | null;
  referenceWarning: string | null;
  referenceStatus: string | null;
  sellerCommissionRate: number;
  buyerFeeRate: number;
  comparison: { recyclerCents: { min: number; max: number }; netCents: { min: number }; commissionCents: { min: number }; gainCents: { min: number; max: number } } | null;
}

/** Parcours « une photo et quelques clics » : photos → proposition IA → confirmation → publication. */
export function DeclareFlow({ action, defaultAddress }: { action: (fd: FormData) => void; defaultAddress: string }) {
  const [step, setStep] = useState<"photos" | "analyse" | "confirm">("photos");
  const [files, setFiles] = useState<File[]>([]);
  const [context, setContext] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pred, setPred] = useState<Prediction | null>(null);
  const [meta, setMeta] = useState<{ provider: string; threshold: number; predictionId: string | null; photos: { path: string; url: string }[] } | null>(null);
  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);

  // Champs du lot (pré-remplis, modifiables en un geste)
  const [material, setMaterial] = useState("acier");
  const [form, setForm] = useState("profilé");
  const [grade, setGrade] = useState("");
  const [condition, setCondition] = useState("chute_propre");
  const [weight, setWeight] = useState(500);
  const [price, setPrice] = useState<string>("");
  const [sugg, setSugg] = useState<Suggestion | null>(null);

  async function analyse() {
    setError(null);
    setStep("analyse");
    const fd = new FormData();
    files.forEach((f) => fd.append("photos", f));
    fd.append("context", context);
    try {
      const r = await fetch("/api/ai/recognize", { method: "POST", body: fd });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Erreur");
      const p: Prediction = d.prediction;
      setPred(p);
      setMeta({ provider: d.provider, threshold: d.threshold, predictionId: d.predictionId, photos: d.photos });
      setMaterial(p.matiere);
      setForm(p.forme);
      setGrade(p.nuance_ou_essence ?? "");
      setCondition(p.etat);
      setWeight(Math.round(p.poids_estime_kg.valeur));
      setPrice("");
      setStep("confirm");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur");
      setStep("photos");
    }
  }

  useEffect(() => {
    if (step !== "confirm" || !(weight > 0)) return;
    const t = setTimeout(async () => {
      const r = await fetch("/api/pricing/suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ material, form, weightKg: weight, pricePerTonneEur: price === "" ? null : Number(price) }),
      });
      if (r.ok) setSugg(await r.json());
    }, 250);
    return () => clearTimeout(t);
  }, [step, material, form, weight, price]);

  if (step !== "confirm") {
    return (
      <Card className="flex flex-col gap-4">
        {error && <Alert tone="red">{error}</Alert>}
        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-background p-8 text-center hover:border-orange">
          <span className="text-5xl" aria-hidden>📷</span>
          <span className="text-lg font-semibold">Prendre ou choisir des photos</span>
          <span className="text-sm text-muted">Benne, rack ou palette — 1 à 5 photos</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic"
            capture="environment"
            multiple
            className="sr-only"
            onChange={(e) => setFiles([...files, ...Array.from(e.target.files ?? [])].slice(0, 5))}
          />
        </label>
        {previews.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {previews.map((u, i) => (
              <div key={u} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={u} alt={`Photo ${i + 1}`} className="h-24 w-24 rounded-lg object-cover" />
                <button type="button" aria-label={`Retirer la photo ${i + 1}`} onClick={() => setFiles(files.filter((_, j) => j !== i))} className="absolute -right-2 -top-2 rounded-full bg-danger px-2 text-white">×</button>
              </div>
            ))}
          </div>
        )}
        <Field label="Une précision ? (facultatif)" htmlFor="ctx" hint="Ex. « chutes de profilés S235 de 1 à 3 m, environ une palette »">
          <Input id="ctx" value={context} onChange={(e) => setContext(e.target.value)} />
        </Field>
        <Button onClick={analyse} disabled={files.length === 0 || step === "analyse"}>
          {step === "analyse" ? "Analyse en cours…" : "Analyser mes photos"}
        </Button>
        {step === "analyse" && (
          <div className="flex flex-col gap-2" aria-busy>
            <div className="skeleton h-6 w-2/3" />
            <div className="skeleton h-6 w-1/2" />
          </div>
        )}
      </Card>
    );
  }

  const lowConfidence = !pred || pred.confiance < (meta?.threshold ?? 0.6) || pred.matiere === "autre";
  const c = sugg?.comparison;
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="photo_paths" value={JSON.stringify(meta?.photos.map((p) => p.path) ?? [])} />
      <input type="hidden" name="ai_prediction" value={JSON.stringify(pred)} />
      <input type="hidden" name="prediction_id" value={meta?.predictionId ?? ""} />
      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-bold">Vérifiez la proposition</h2>
          {meta?.provider === "claude" ? (
            <Badge tone={lowConfidence ? "orange" : "green"}>Reconnaissance IA — confiance {Math.round((pred?.confiance ?? 0) * 100)} %</Badge>
          ) : (
            <Badge tone="orange">Mode dégradé : pas d&apos;IA configurée</Badge>
          )}
        </div>
        {lowConfidence && <Alert>Confiance faible ou matière non reconnue : complétez le formulaire court ci-dessous. Vous gardez la main sur chaque champ.</Alert>}
        {pred?.avertissements.map((w) => <Alert key={w}>{w}</Alert>)}
        <div className="flex gap-2 overflow-x-auto">
          {meta?.photos.map((p, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={p.path} src={p.url} alt={`Photo ${i + 1}`} className="h-20 w-20 rounded-lg object-cover" />
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Matière" htmlFor="material">
            <Select id="material" name="material" value={material} onChange={(e) => setMaterial(e.target.value)}>
              {MATERIALS.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}
            </Select>
          </Field>
          <Field label="Forme" htmlFor="form">
            <Input id="form" name="form" list="forms" value={form} onChange={(e) => setForm(e.target.value)} />
            <datalist id="forms">{FORMS.map((f) => <option key={f} value={f} />)}</datalist>
          </Field>
          <Field label="Nuance / essence" htmlFor="grade" hint="Ex. S235, 304L, chêne, PEHD">
            <Input id="grade" name="grade" value={grade} onChange={(e) => setGrade(e.target.value)} />
          </Field>
          <Field label="État" htmlFor="condition">
            <Select id="condition" name="condition" value={condition} onChange={(e) => setCondition(e.target.value)}>
              {CONDITIONS.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}
            </Select>
          </Field>
          <Field label="Poids estimé (kg)" htmlFor="w" hint={pred && meta?.provider === "claude" ? `Fourchette IA : ${pred.poids_estime_kg.min} – ${pred.poids_estime_kg.max} kg. La pesée fera foi.` : "La pesée à la réception fera foi."}>
            <Input id="w" name="estimated_weight_kg" type="number" min={1} required value={weight} onChange={(e) => setWeight(Number(e.target.value))} />
          </Field>
          <Field label="Prix (€/t)" htmlFor="price" hint={sugg?.suggestedPerTonneCents ? `Suggéré : ${eur(sugg.suggestedPerTonneCents, { decimals: false })}/t (50 % du neuf)` : "Pas de prix de référence pour cette matière : indiquez votre prix."}>
            <Input id="price" name="price_per_t_eur" type="number" min={0} step="1" placeholder={sugg?.suggestedPerTonneCents ? String(sugg.suggestedPerTonneCents / 100) : ""} value={price} onChange={(e) => setPrice(e.target.value)} />
          </Field>
        </div>
        <details>
          <summary className="cursor-pointer text-sm font-semibold">Plus de détails (facultatif)</summary>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <Field label="Dimensions" htmlFor="dim"><Input id="dim" name="dimensions" defaultValue={pred?.dimensions_estimees ?? ""} /></Field>
            <Field label="Conditionnement" htmlFor="pack"><Input id="pack" name="packaging" defaultValue="Palette filmée, matière triée et propre" /></Field>
            <Field label="Adresse d'enlèvement" htmlFor="addr"><Input id="addr" name="pickup_address" defaultValue={defaultAddress} /></Field>
            <Field label="Qualification juridique" htmlFor="legal" hint="À confirmer par un juriste (choisit le modèle de documents).">
              <Select id="legal" name="legal_qualification" defaultValue="a_confirmer">
                {LEGAL_QUALIFICATIONS.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}
              </Select>
            </Field>
            <div className="sm:col-span-2"><Field label="Description" htmlFor="desc"><Textarea id="desc" name="description" /></Field></div>
          </div>
        </details>
      </Card>

      <Card aria-live="polite">
        <h2 className="mb-2 font-bold">Comparaison en direct</h2>
        {sugg?.referenceWarning && <div className="mb-2"><Alert>{sugg.referenceWarning}</Alert></div>}
        {sugg?.warning && <div className="mb-2"><Alert>{sugg.warning}</Alert></div>}
        {sugg?.totalCents != null ? (
          <div className="grid gap-2 text-sm sm:grid-cols-3">
            <div className="rounded-lg bg-background p-3">
              <p className="text-muted">Au ferrailleur / recycleur</p>
              <p className="text-lg font-bold">{c ? (c.recyclerCents.min < 0 ? `vous payez ${eur(-c.recyclerCents.max, { decimals: false })} à ${eur(-c.recyclerCents.min, { decimals: false })}` : `${eur(c.recyclerCents.min, { decimals: false })} à ${eur(c.recyclerCents.max, { decimals: false })}`) : "—"}</p>
            </div>
            <div className="rounded-lg bg-green-soft p-3">
              <p className="text-muted">Avec La Bonne Chute (net)</p>
              <p className="text-lg font-bold text-green">{eur(c ? c.netCents.min : Math.round(sugg.totalCents * (1 - sugg.sellerCommissionRate)), { decimals: false })}</p>
              <p className="text-xs text-muted">Prix affiché {eur(sugg.totalCents, { decimals: false })} − commission {Math.round(sugg.sellerCommissionRate * 100)} %</p>
            </div>
            <div className="rounded-lg bg-orange-soft p-3">
              <p className="text-muted">Gain</p>
              <p className="text-lg font-bold text-orange">{c ? `${eur(c.gainCents.max, { decimals: false })} à ${eur(c.gainCents.min, { decimals: false })}` : "—"}</p>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted">Indiquez un prix à la tonne pour voir la comparaison.</p>
        )}
        {sugg?.referenceStatus === "a_valider" && <p className="mt-2 text-xs text-muted">Prix de référence « à valider » (projet étudiant).</p>}
      </Card>

      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" name="publish" value="1" className="flex-1">✓ Publier le lot</Button>
        <Button type="submit" name="publish" value="0" variant="secondary">Enregistrer en brouillon</Button>
      </div>
    </form>
  );
}
