"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import clsx from "clsx";
import { ArrowLeft, ArrowRight, Camera, Check, Gauge, ImagePlus, Info, Magnet, RotateCcw, Save, ScanLine, Sparkles, X } from "lucide-react";
import { Alert, Badge, Button, Card, Field, Input, Select, Stepper, Textarea } from "./ui";
import { CompareBars } from "./charts";
import { CONDITIONS, FORMS, LEGAL_QUALIFICATIONS, MATERIALS, eur } from "@/lib/format";
import { duration, ease } from "@/lib/motion";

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
  coefficientBase: number | null;
}
interface Meta {
  provider: string;
  threshold: number;
  predictionId: string | null;
  photos: { path: string; url: string }[];
}
interface Draft {
  savedAt: number;
  pred: Prediction | null;
  meta: Meta;
  material: string;
  form: string;
  grade: string;
  condition: string;
  weight: number;
  price: string;
  dimensions: string;
  packaging: string;
  address: string;
  description: string;
}

const STEPS = ["Photo", "Vérification IA", "Prix", "Publier"];
const DRAFT_KEY = "lbc_declare_draft";
/** Coefficients « aimants » du curseur de prix (part du prix du neuf). */
const MAGNETS = [0.4, 0.6];

/**
 * Parcours « Déclarer des chutes » en 4 étapes : Photo → Vérification IA → Prix → Publier.
 * Tous les champs restent dans un seul <form> (les étapes inactives sont masquées) : le contrat
 * avec l'action serveur `declareLotAction` est inchangé. Brouillon local automatique.
 */
export function DeclareFlow({ action, defaultAddress }: { action: (fd: FormData) => void; defaultAddress: string }) {
  const [step, setStep] = useState(0);
  const [analysing, setAnalysing] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [context, setContext] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pred, setPred] = useState<Prediction | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [flash, setFlash] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  const [material, setMaterial] = useState("acier");
  const [form, setForm] = useState("profilé");
  const [grade, setGrade] = useState("");
  const [condition, setCondition] = useState("chute_propre");
  const [weight, setWeight] = useState(500);
  const [price, setPrice] = useState<string>("");
  const [dimensions, setDimensions] = useState("");
  const [packaging, setPackaging] = useState("Palette filmée, matière triée et propre");
  const [address, setAddress] = useState(defaultAddress);
  const [description, setDescription] = useState("");
  const [sugg, setSugg] = useState<Suggestion | null>(null);
  const [magnet, setMagnet] = useState<number | null>(null);

  // Brouillon : proposition de reprise au montage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const d = JSON.parse(raw) as Draft;
      if (Date.now() - d.savedAt < 7 * 24 * 3600 * 1000 && d.meta?.photos?.length) setDraft(d);
      else localStorage.removeItem(DRAFT_KEY);
    } catch {
      /* brouillon illisible : ignoré */
    }
  }, []);

  // Brouillon : sauvegarde automatique dès qu'une analyse existe
  useEffect(() => {
    if (!meta || step === 0) return;
    const t = setTimeout(() => {
      const d: Draft = { savedAt: Date.now(), pred, meta, material, form, grade, condition, weight, price, dimensions, packaging, address, description };
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
        setSavedAt(d.savedAt);
      } catch {
        /* stockage plein ou désactivé */
      }
    }, 600);
    return () => clearTimeout(t);
  }, [meta, step, pred, material, form, grade, condition, weight, price, dimensions, packaging, address, description]);

  function resume(d: Draft) {
    setPred(d.pred);
    setMeta(d.meta);
    setMaterial(d.material);
    setForm(d.form);
    setGrade(d.grade);
    setCondition(d.condition);
    setWeight(d.weight);
    setPrice(d.price);
    setDimensions(d.dimensions);
    setPackaging(d.packaging);
    setAddress(d.address || defaultAddress);
    setDescription(d.description);
    setDraft(null);
    setStep(1);
  }
  function discardDraft() {
    localStorage.removeItem(DRAFT_KEY);
    setDraft(null);
  }

  function addFiles(list: FileList | null) {
    const next = [...files, ...Array.from(list ?? [])].slice(0, 5);
    setFiles(next);
    setFlash(true);
    setTimeout(() => setFlash(false), 180);
  }

  async function analyse() {
    setError(null);
    setAnalysing(true);
    setStep(1);
    const fd = new FormData();
    files.forEach((f) => fd.append("photos", f));
    fd.append("context", context);
    const started = Date.now();
    try {
      const r = await fetch("/api/ai/recognize", { method: "POST", body: fd });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Erreur");
      // Laisse le balayage se terminer une fois (lisibilité), sans bloquer au-delà.
      const wait = 900 - (Date.now() - started);
      if (wait > 0) await new Promise((res) => setTimeout(res, wait));
      const p: Prediction = d.prediction;
      setPred(p);
      setMeta({ provider: d.provider, threshold: d.threshold, predictionId: d.predictionId, photos: d.photos });
      setMaterial(p.matiere);
      setForm(p.forme);
      setGrade(p.nuance_ou_essence ?? "");
      setCondition(p.etat);
      setWeight(Math.round(p.poids_estime_kg.valeur));
      setDimensions(p.dimensions_estimees ?? "");
      setPrice("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur");
      setStep(0);
    } finally {
      setAnalysing(false);
    }
  }

  // Suggestion de prix et comparaison en direct
  useEffect(() => {
    if (!meta || !(weight > 0)) return;
    const t = setTimeout(async () => {
      const r = await fetch("/api/pricing/suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ material, form, weightKg: weight, pricePerTonneEur: price === "" ? null : Number(price) }),
      });
      if (r.ok) setSugg(await r.json());
    }, 250);
    return () => clearTimeout(t);
  }, [meta, material, form, weight, price]);

  const threshold = meta?.threshold ?? 0.6;
  const confidence = pred?.confiance ?? 0;
  const lowConfidence = !pred || confidence < threshold || pred.matiere === "autre";
  const aiOn = meta?.provider === "claude";
  const c = sugg?.comparison;
  const newMid = sugg?.coefficientBase ?? null; // centimes / t
  const effectivePrice = price === "" ? (sugg?.suggestedPerTonneCents ?? 0) / 100 : Number(price);
  const totalCents = sugg?.totalCents ?? null;

  function onSlide(v: number) {
    if (!newMid) return setPrice(String(v));
    const ratio = (v * 100) / newMid;
    const hit = MAGNETS.find((m) => Math.abs(ratio - m) < 0.025);
    if (hit != null) {
      setMagnet(hit);
      setPrice(String(Math.round((newMid * hit) / 100)));
    } else {
      setMagnet(null);
      setPrice(String(v));
    }
  }

  const canNext = step === 1 ? !analysing && !!meta && weight > 0 : step === 2 ? effectivePrice > 0 : true;

  return (
    <form action={action} onSubmit={() => localStorage.removeItem(DRAFT_KEY)} className="flex flex-col gap-5">
      <input type="hidden" name="photo_paths" value={JSON.stringify(meta?.photos.map((p) => p.path) ?? [])} />
      <input type="hidden" name="ai_prediction" value={JSON.stringify(pred)} />
      <input type="hidden" name="prediction_id" value={meta?.predictionId ?? ""} />

      <Stepper steps={STEPS} current={step} />

      {draft && step === 0 && (
        <Card className="flex flex-wrap items-center gap-3 border-accent/40">
          <Save aria-hidden className="h-5 w-5 text-accent" />
          <p className="flex-1 text-sm">
            Un brouillon du {new Date(draft.savedAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })} est disponible ({MATERIALS.find((m) => m.code === draft.material)?.label ?? draft.material}, {draft.weight} kg).
          </p>
          <Button type="button" variant="secondary" onClick={() => resume(draft)}>
            <RotateCcw aria-hidden className="h-4 w-4" /> Reprendre
          </Button>
          <Button type="button" variant="ghost" onClick={discardDraft}>Ignorer</Button>
        </Card>
      )}

      {/* Étape 1 — Photo */}
      <section hidden={step !== 0} aria-labelledby="st-photo">
        <Card className="flex flex-col gap-4">
          <h2 id="st-photo" className="font-display text-lg font-bold">Photographiez vos chutes</h2>
          {error && <Alert tone="red">{error}</Alert>}
          <label
            className={clsx(
              "group relative flex cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-xl border-2 border-dashed border-line bg-bg-1 p-8 text-center transition-colors hover:border-accent focus-within:border-accent",
              files.length === 0 && "pulse-ring",
            )}
          >
            <span className="grid h-16 w-16 place-items-center rounded-full bg-accent/10 text-accent transition-transform group-hover:scale-105">
              <Camera aria-hidden className="h-8 w-8" />
            </span>
            <span className="text-lg font-semibold">Prendre ou choisir des photos</span>
            <span className="text-sm text-text-2">Benne, rack ou palette — 1 à 5 photos</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic"
              capture="environment"
              multiple
              className="sr-only"
              onChange={(e) => addFiles(e.target.files)}
            />
            <AnimatePresence>
              {flash && (
                <motion.span
                  aria-hidden
                  className="pointer-events-none absolute inset-0 bg-white"
                  initial={{ opacity: 0.7 }}
                  animate={{ opacity: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18 }}
                />
              )}
            </AnimatePresence>
          </label>
          {previews.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              <AnimatePresence initial={false}>
                {previews.map((u, i) => (
                  <motion.li
                    key={u}
                    className="relative"
                    initial={{ opacity: 0, scale: 0.85 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.85 }}
                    transition={{ duration: duration.fast, ease: ease.enter }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={u} alt={`Photo ${i + 1}`} className="h-24 w-24 rounded-lg border border-line object-cover" />
                    <button
                      type="button"
                      aria-label={`Retirer la photo ${i + 1}`}
                      onClick={() => setFiles(files.filter((_, j) => j !== i))}
                      className="absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-danger text-white"
                    >
                      <X aria-hidden className="h-3.5 w-3.5" />
                    </button>
                  </motion.li>
                ))}
              </AnimatePresence>
              {previews.length < 5 && (
                <li className="grid h-24 w-24 place-items-center rounded-lg border border-dashed border-line text-text-3" aria-hidden>
                  <ImagePlus className="h-6 w-6" />
                </li>
              )}
            </ul>
          )}
          <Field label="Une précision ? (facultatif)" htmlFor="ctx" hint="Ex. « chutes de profilés S235 de 1 à 3 m, environ une palette »">
            <Input id="ctx" value={context} onChange={(e) => setContext(e.target.value)} />
          </Field>
          <Button type="button" onClick={analyse} disabled={files.length === 0 || analysing}>
            <ScanLine aria-hidden className="h-4 w-4" /> Analyser mes photos
          </Button>
        </Card>
      </section>

      {/* Étape 2 — Vérification IA */}
      <section hidden={step !== 1} aria-labelledby="st-ia" aria-busy={analysing}>
        {analysing ? (
          <ScanPreview src={previews[0]} />
        ) : (
          meta && (
            <Card className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="st-ia" className="font-display text-lg font-bold">Vérifiez la proposition</h2>
                {aiOn ? (
                  <Badge tone={lowConfidence ? "warning" : "green"}>
                    <Sparkles aria-hidden className="h-3.5 w-3.5" /> Reconnaissance IA
                  </Badge>
                ) : (
                  <Badge tone="warning">Mode dégradé : pas d&apos;IA configurée</Badge>
                )}
              </div>
              {aiOn && <ConfidenceMeter value={confidence} threshold={threshold} />}
              {lowConfidence && (
                <Alert>Confiance faible ou matière non reconnue : les champs surlignés sont à vérifier. Vous gardez la main sur chaque champ.</Alert>
              )}
              {pred?.avertissements.map((w) => <Alert key={w}>{w}</Alert>)}
              <div className="flex gap-2 overflow-x-auto">
                {meta.photos.map((p, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={p.path} src={previews[i] ?? p.url} alt={`Photo ${i + 1}`} className="h-20 w-20 rounded-lg border border-line object-cover" />
                ))}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <AiField ai={aiOn} low={lowConfidence} index={0}>
                  <Field label="Matière" htmlFor="material">
                    <Select id="material" name="material" value={material} onChange={(e) => setMaterial(e.target.value)}>
                      {MATERIALS.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}
                    </Select>
                  </Field>
                </AiField>
                <AiField ai={aiOn} low={lowConfidence} index={1}>
                  <Field label="Forme" htmlFor="form">
                    <Input id="form" name="form" list="forms" value={form} onChange={(e) => setForm(e.target.value)} />
                    <datalist id="forms">{FORMS.map((f) => <option key={f} value={f} />)}</datalist>
                  </Field>
                </AiField>
                <AiField ai={aiOn && !!pred?.nuance_ou_essence} low={lowConfidence} index={2}>
                  <Field label="Nuance / essence" htmlFor="grade" hint="Ex. S235, 304L, chêne, PEHD">
                    <Input id="grade" name="grade" value={grade} onChange={(e) => setGrade(e.target.value)} />
                  </Field>
                </AiField>
                <AiField ai={aiOn} low={false} index={3}>
                  <Field label="État" htmlFor="condition">
                    <Select id="condition" name="condition" value={condition} onChange={(e) => setCondition(e.target.value)}>
                      {CONDITIONS.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}
                    </Select>
                  </Field>
                </AiField>
                <AiField ai={aiOn} low={lowConfidence} index={4}>
                  <Field
                    label="Poids estimé (kg)"
                    htmlFor="w"
                    hint={pred && aiOn ? `Fourchette IA : ${pred.poids_estime_kg.min} – ${pred.poids_estime_kg.max} kg. La pesée fera foi.` : "La pesée à la réception fera foi."}
                  >
                    <Input id="w" name="estimated_weight_kg" type="number" min={1} required value={weight} onChange={(e) => setWeight(Number(e.target.value))} />
                  </Field>
                </AiField>
                <AiField ai={aiOn && !!pred?.dimensions_estimees} low={false} index={5}>
                  <Field label="Dimensions" htmlFor="dim">
                    <Input id="dim" name="dimensions" value={dimensions} onChange={(e) => setDimensions(e.target.value)} />
                  </Field>
                </AiField>
              </div>
            </Card>
          )
        )}
      </section>

      {/* Étape 3 — Prix */}
      <section hidden={step !== 2} aria-labelledby="st-prix">
        <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
          <Card className="flex flex-col gap-4">
            <h2 id="st-prix" className="font-display text-lg font-bold">Fixez votre prix</h2>
            {newMid ? (
              <div>
                <div className="mb-2 flex items-baseline justify-between text-sm">
                  <span className="text-text-2">Part du prix du neuf</span>
                  <span className="tabular font-display text-2xl font-bold text-accent">{Math.round(((effectivePrice * 100) / newMid) * 100)} %</span>
                </div>
                <div className="relative">
                  <input
                    type="range"
                    aria-label="Curseur de prix (€/t)"
                    min={Math.round((newMid * 0.1) / 100)}
                    max={Math.round((newMid * 0.9) / 100)}
                    step={1}
                    value={effectivePrice || Math.round((newMid * 0.5) / 100)}
                    onChange={(e) => onSlide(Number(e.target.value))}
                    className="w-full accent-[var(--accent)]"
                  />
                  <div className="pointer-events-none relative mt-1 h-5 text-[11px] text-text-3" aria-hidden>
                    {MAGNETS.map((m) => (
                      <span
                        key={m}
                        className={clsx("absolute -translate-x-1/2 transition-colors", magnet === m && "font-bold text-accent")}
                        style={{ left: `${((m - 0.1) / 0.8) * 100}%` }}
                      >
                        <Magnet className="mx-auto h-3 w-3" />
                        {Math.round(m * 100)} %
                      </span>
                    ))}
                  </div>
                </div>
                <p className="mt-3 text-xs text-text-3">
                  Neuf : environ {eur(newMid, { decimals: false })}/t. Les lots entre 40 et 60 % du neuf partent le plus vite.
                </p>
              </div>
            ) : (
              <Alert tone="info">Pas de prix de référence pour cette matière : indiquez votre prix.</Alert>
            )}
            <Field
              label="Prix (€/t)"
              htmlFor="price"
              hint={sugg?.suggestedPerTonneCents ? `Suggéré : ${eur(sugg.suggestedPerTonneCents, { decimals: false })}/t (50 % du neuf)` : undefined}
            >
              <Input
                id="price"
                name="price_per_t_eur"
                type="number"
                min={0}
                step="1"
                placeholder={sugg?.suggestedPerTonneCents ? String(Math.round(sugg.suggestedPerTonneCents / 100)) : ""}
                value={price}
                onChange={(e) => {
                  setMagnet(null);
                  setPrice(e.target.value);
                }}
              />
            </Field>
            {sugg?.warning && <Alert>{sugg.warning}</Alert>}
            {sugg?.referenceWarning && <Alert tone="info">{sugg.referenceWarning}</Alert>}
          </Card>

          <Card aria-live="polite" className="flex flex-col gap-4">
            <h2 className="font-display text-lg font-bold">Comparaison en direct</h2>
            {totalCents != null && c ? (
              <>
                <CompareBars
                  format={(n) => eur(n, { decimals: false })}
                  items={[
                    { label: "Au ferrailleur / recycleur", value: Math.max(0, c.recyclerCents.max), color: "var(--text-3)" },
                    { label: "Avec La Bonne Chute (net)", value: c.netCents.min, color: "var(--accent)", strong: true },
                  ]}
                />
                <div className="rounded-lg bg-success/10 p-3">
                  <p className="text-sm text-text-2">Gain estimé</p>
                  <p className="tabular font-display text-2xl font-bold text-success">
                    {eur(Math.min(c.gainCents.min, c.gainCents.max), { decimals: false })} à {eur(Math.max(c.gainCents.min, c.gainCents.max), { decimals: false })}
                  </p>
                </div>
                <p className="text-xs text-text-3">
                  Prix affiché {eur(totalCents, { decimals: false })} − commission {Math.round((sugg?.sellerCommissionRate ?? 0) * 100)} %.
                  {c.recyclerCents.min < 0 && " Pour cette matière, le recycleur facture souvent l'enlèvement."}
                </p>
              </>
            ) : totalCents != null ? (
              <p className="tabular font-display text-2xl font-bold">{eur(totalCents, { decimals: false })} <span className="text-sm font-normal text-text-2">prix affiché du lot</span></p>
            ) : (
              <p className="text-sm text-text-2">Indiquez un prix à la tonne pour voir la comparaison.</p>
            )}
            {sugg?.referenceStatus === "a_valider" && <p className="text-xs text-text-3">Prix de référence « à valider » (projet étudiant).</p>}
          </Card>
        </div>
      </section>

      {/* Étape 4 — Publier */}
      <section hidden={step !== 3} aria-labelledby="st-pub">
        <Card className="flex flex-col gap-4">
          <h2 id="st-pub" className="font-display text-lg font-bold">Dernière vérification</h2>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <Row k="Matière" v={`${MATERIALS.find((m) => m.code === material)?.label ?? material}${grade ? ` — ${grade}` : ""}`} />
            <Row k="Forme / état" v={`${form} — ${CONDITIONS.find((m) => m.code === condition)?.label ?? condition}`} />
            <Row k="Poids estimé" v={`${weight.toLocaleString("fr-FR")} kg`} />
            <Row k="Prix" v={effectivePrice > 0 ? `${effectivePrice.toLocaleString("fr-FR")} €/t — ${totalCents != null ? eur(totalCents, { decimals: false }) : "—"}` : "—"} />
          </dl>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Conditionnement" htmlFor="pack"><Input id="pack" name="packaging" value={packaging} onChange={(e) => setPackaging(e.target.value)} /></Field>
            <Field label="Adresse d'enlèvement" htmlFor="addr"><Input id="addr" name="pickup_address" value={address} onChange={(e) => setAddress(e.target.value)} /></Field>
            <Field label="Qualification juridique" htmlFor="legal" hint="À confirmer par un juriste (choisit le modèle de documents).">
              <Select id="legal" name="legal_qualification" defaultValue="a_confirmer">
                {LEGAL_QUALIFICATIONS.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}
              </Select>
            </Field>
            <div className="sm:col-span-2">
              <Field label="Description (facultatif)" htmlFor="desc"><Textarea id="desc" name="description" value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="submit" name="publish" value="1" className="flex-1">
              <Check aria-hidden className="h-4 w-4" /> Publier le lot
            </Button>
            <Button type="submit" name="publish" value="0" variant="secondary">Enregistrer en brouillon</Button>
          </div>
        </Card>
      </section>

      {step > 0 && (
        <div className="flex items-center gap-3">
          <Button type="button" variant="ghost" onClick={() => setStep(step === 1 ? 0 : step - 1)} disabled={analysing}>
            <ArrowLeft aria-hidden className="h-4 w-4" /> Retour
          </Button>
          {savedAt && (
            <span className="flex items-center gap-1 text-xs text-text-3" role="status">
              <Save aria-hidden className="h-3.5 w-3.5" /> Brouillon enregistré sur cet appareil
            </span>
          )}
          {step < 3 && (
            <Button type="button" className="ml-auto" onClick={() => setStep(step + 1)} disabled={!canNext}>
              Continuer <ArrowRight aria-hidden className="h-4 w-4" />
            </Button>
          )}
        </div>
      )}
    </form>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3 border-b border-line py-1.5">
      <dt className="text-text-2">{k}</dt>
      <dd className="tabular text-right font-medium">{v}</dd>
    </div>
  );
}

/** Champ pré-rempli par l'IA : apparaît en cascade, surligné en ambre si la confiance est faible. */
function AiField({ ai, low, index, children }: { ai: boolean; low: boolean; index: number; children: React.ReactNode }) {
  return (
    <div className={clsx("rise relative rounded-lg", ai && low && "low-confidence border border-transparent p-2")} style={{ animationDelay: `${index * 90}ms` }}>
      {ai && (
        <span className={clsx("absolute right-1 top-0 inline-flex items-center gap-1 text-[11px] font-medium", low ? "text-warning" : "text-success")}>
          {low ? <Info aria-hidden className="h-3 w-3" /> : <Sparkles aria-hidden className="h-3 w-3" />}
          {low ? "à vérifier" : "IA"}
        </span>
      )}
      {children}
    </div>
  );
}

function ConfidenceMeter({ value, threshold }: { value: number; threshold: number }) {
  const pct = Math.round(value * 100);
  const ok = value >= threshold;
  return (
    <div className="flex items-center gap-3 text-sm">
      <Gauge aria-hidden className={clsx("h-4 w-4", ok ? "text-success" : "text-warning")} />
      <span className="text-text-2">Confiance</span>
      <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-bg-3" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Confiance de la reconnaissance">
        <div className={clsx("h-full origin-left rounded-full", ok ? "bg-success" : "bg-warning")} style={{ width: `${pct}%`, animation: "rise 600ms var(--ease-enter) both" }} />
        <span aria-hidden className="absolute top-0 h-full w-px bg-text-2" style={{ left: `${threshold * 100}%` }} />
      </div>
      <span className="tabular font-semibold">{pct} %</span>
    </div>
  );
}

/** Photo en cours d'analyse : faisceau de balayage + cadres de détection. */
function ScanPreview({ src }: { src?: string }) {
  const boxes = useRef([
    { l: 12, t: 18, w: 34, h: 28, d: 250 },
    { l: 52, t: 40, w: 30, h: 34, d: 550 },
    { l: 22, t: 58, w: 26, h: 24, d: 850 },
  ]).current;
  return (
    <Card className="flex flex-col items-center gap-4">
      <div className="relative aspect-[4/3] w-full max-w-md overflow-hidden rounded-xl border border-line bg-bg-1">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="Photo en cours d'analyse" className="h-full w-full object-cover opacity-80" />
        ) : (
          <div className="blueprint h-full w-full" />
        )}
        <div aria-hidden className="absolute inset-x-0 top-0 h-1/3 bg-gradient-to-b from-transparent via-accent/40 to-transparent" style={{ animation: "scan 1.6s var(--ease-standard) infinite" }} />
        {boxes.map((b, i) => (
          <span
            key={i}
            aria-hidden
            className="rise absolute rounded border-2 border-accent shadow-[0_0_0_1px_rgba(0,0,0,.3)]"
            style={{ left: `${b.l}%`, top: `${b.t}%`, width: `${b.w}%`, height: `${b.h}%`, animationDelay: `${b.d}ms` }}
          />
        ))}
      </div>
      <p className="flex items-center gap-2 text-sm text-text-2" role="status">
        <ScanLine aria-hidden className="h-4 w-4 text-accent" /> Analyse en cours… matière, forme et poids
      </p>
    </Card>
  );
}
