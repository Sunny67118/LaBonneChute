"use client";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import clsx from "clsx";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, ClipboardList, Copy, Gauge, Info, Magnet, RotateCcw, Save, ScanLine, ShieldAlert, Sparkles } from "lucide-react";
import { Alert, Badge, Button, Card, Field, Input, Select, Stepper, Textarea } from "./ui";
import { CompareBars } from "./charts";
import { CONDITIONS, FORMS, LEGAL_QUALIFICATIONS, MATERIALS, eur } from "@/lib/format";
import { PhotoManager, type PhotoView } from "./photos/photo-manager";
import { SpecForm } from "./specs/spec-form";
import { SpecSheet } from "./specs/spec-sheet";
import { computeCompleteness, defsFor, designationOf, validateSpecs, type FieldDef, type PlausibilityRange, type ProvenanceMap, type RefGrade, type Specs } from "@/lib/specs";

export interface DeclareRefs {
  defs: FieldDef[];
  grades: RefGrade[];
  ranges: PlausibilityRange[];
  hazards: { code: string; family: string | null; question: string }[];
}
export interface SpecTemplate {
  id: string;
  name: string;
  material: string;
  form: string | null;
  grade: string | null;
  condition: string | null;
  packaging: string | null;
  specs: Specs;
  spec_provenance: ProvenanceMap;
}
export type LastLotSpecs = Record<string, { reference: string; designation: string | null; form: string | null; grade: string | null; condition: string; specs: Specs; spec_provenance: ProvenanceMap }>;

/** Clé de la désignation selon la famille (préremplie par l'IA, provenance « estimé par l'IA »). */
function aiDesignation(defs: FieldDef[], material: string, raw: string | null): [string, string] | null {
  if (!raw) return null;
  const key = { acier: "nuance", inox: "nuance", aluminium: "alliage", cuivre_laiton: "designation", bois: "essence", plastique: "polymere" }[material];
  const d = key ? defs.find((x) => x.family === material && x.key === key) : null;
  if (!d) return null;
  if (d.options.length) {
    const n = (x: string) => x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\s-]/g, "");
    const hit = d.options.find((o) => n(o.value) === n(raw) || n(o.label) === n(raw));
    return hit ? [d.key, hit.value] : d.type === "autocomplete" ? [d.key, raw] : null;
  }
  return [d.key, raw];
}

interface Prediction {
  matiere: string;
  nuance_ou_essence: string | null;
  forme: string;
  etat: string;
  poids_estime_kg: { valeur: number | null; min: number | null; max: number | null };
  dimensions_estimees: string | null;
  confiance: number;
  avertissements: string[];
  details?: {
    champs: Record<string, number>;
    quantite: string | null;
    conditionnement: string | null;
    methode_poids: string;
    reperes: string[];
    questions: string[];
    zones: { photo: number; x: number; y: number; w: number; h: number; label: string }[];
  };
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
  photos: PhotoView[];
  notice?: string | null;
  analysedIds?: string[];
  key?: string;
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
  specs?: Specs;
  prov?: ProvenanceMap;
}

const STEPS = ["Photos", "Matière", "Fiche technique", "Prix", "Aperçu", "Publier"];
const DRAFT_KEY = "lbc_declare_draft";
const subscribeStorage = (cb: () => void) => {
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
};
/** Photo en cours d'analyse : cadres de détection (positions fixes, purement décoratives). */
const SCAN_BOXES = [
  { l: 12, t: 18, w: 34, h: 28, d: 250 },
  { l: 52, t: 40, w: 30, h: 34, d: 550 },
  { l: 22, t: 58, w: 26, h: 24, d: 850 },
];
/** Coefficients « aimants » du curseur de prix (part du prix du neuf). */
const MAGNETS = [0.4, 0.6];

/**
 * Parcours « Déclarer des chutes » en 4 étapes : Photo → Vérification IA → Prix → Publier.
 * Tous les champs restent dans un seul <form> (les étapes inactives sont masquées) : le contrat
 * avec l'action serveur `declareLotAction` est inchangé. Brouillon local automatique.
 */
export function DeclareFlow({
  action,
  defaultAddress,
  refs,
  templates = [],
  lastSpecs = {},
}: {
  action: (fd: FormData) => void;
  defaultAddress: string;
  refs: DeclareRefs;
  templates?: SpecTemplate[];
  lastSpecs?: LastLotSpecs;
}) {
  const [step, setStep] = useState(0);
  const [analysing, setAnalysing] = useState(false);
  const [photos, setPhotos] = useState<PhotoView[]>([]);
  const [managerKey, setManagerKey] = useState(0);
  const [context, setContext] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pred, setPred] = useState<Prediction | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [draftDismissed, setDraftDismissed] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const rawDraft = useSyncExternalStore(subscribeStorage, () => localStorage.getItem(DRAFT_KEY), () => null);
  const draft = useMemo<Draft | null>(() => {
    if (!rawDraft || draftDismissed) return null;
    try {
      const d = JSON.parse(rawDraft) as Draft;
      return Date.now() - d.savedAt < 7 * 24 * 3600 * 1000 && d.meta?.photos?.length ? d : null;
    } catch {
      return null;
    }
  }, [rawDraft, draftDismissed]);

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
  const [specs, setSpecs] = useState<Specs>({});
  const [prov, setProv] = useState<ProvenanceMap>({});
  const [nonDangerous, setNonDangerous] = useState(false);
  const [hazard, setHazard] = useState<Record<string, boolean>>({});
  const [saveTemplate, setSaveTemplate] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const [prefillNote, setPrefillNote] = useState<string | null>(null);
  const famDefs = useMemo(() => defsFor(refs.defs, material, condition), [refs.defs, material, condition]);
  const missingRequired = useMemo(() => validateSpecs(famDefs, specs, { enforceRequired: true }).errors, [famDefs, specs]);
  const completeness = useMemo(() => computeCompleteness(famDefs, specs, prov, { hasConfirmedCertificate: false, family: material }), [famDefs, specs, prov, material]);
  const hazards = refs.hazards.filter((h) => h.family == null || h.family === material);
  const hazardYes = hazards.filter((h) => hazard[h.code]);
  const last = lastSpecs[material];
  const familyTemplates = templates.filter((t) => t.material === material);

  function applySpecs(next: Specs, nextProv: ProvenanceMap, note: string) {
    // Les valeurs déjà saisies sont conservées ; seules les cases vides sont complétées.
    setSpecs((cur) => ({ ...next, ...Object.fromEntries(Object.entries(cur).filter(([, v]) => v != null && v !== "")) }));
    setProv((cur) => ({ ...nextProv, ...cur }));
    setPrefillNote(note);
  }
  function applyTemplate(id: string) {
    const t = templates.find((x) => x.id === id);
    if (!t) return;
    if (t.form) setForm(t.form);
    if (t.grade) setGrade(t.grade);
    if (t.condition) setCondition(t.condition);
    if (t.packaging) setPackaging(t.packaging);
    applySpecs(t.specs, t.spec_provenance, `Fiche modèle « ${t.name} » appliquée : vérifiez les valeurs propres à ce lot.`);
  }

  // Brouillon : sauvegarde automatique dès qu'une analyse existe
  useEffect(() => {
    if (!meta || step === 0) return;
    const t = setTimeout(() => {
      const d: Draft = { savedAt: Date.now(), pred, meta, material, form, grade, condition, weight, price, dimensions, packaging, address, description, specs, prov };
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
        setSavedAt(d.savedAt);
      } catch {
        /* stockage plein ou désactivé */
      }
    }, 600);
    return () => clearTimeout(t);
  }, [meta, step, pred, material, form, grade, condition, weight, price, dimensions, packaging, address, description, specs, prov]);

  async function resume(d: Draft) {
    // Les URL signées du brouillon ont expiré : on redemande les photos encore en attente côté serveur.
    const r = await fetch(`/api/photos?ids=${d.meta.photos.map((p) => p.id).join(",")}`);
    const fresh: PhotoView[] = r.ok ? (await r.json()).photos : [];
    if (fresh.length === 0) {
      discardDraft();
      setError("Les photos de ce brouillon ne sont plus disponibles : reprenez-les.");
      return;
    }
    setPhotos(fresh);
    setManagerKey((k) => k + 1);
    setPred(d.pred);
    setMeta({ ...d.meta, photos: fresh });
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
    setSpecs(d.specs ?? {});
    setProv(d.prov ?? {});
    setDraftDismissed(true);
    setStep(1);
  }
  function discardDraft() {
    localStorage.removeItem(DRAFT_KEY);
    setDraftDismissed(true);
  }

  const photoKey = `${photos.map((p) => p.id).join(",")}|${context.trim()}`;
  const [abort, setAbort] = useState<AbortController | null>(null);

  /** Abandon de l'attente : on passe en saisie manuelle sans perdre les photos. */
  function goManual() {
    abort?.abort();
    setPred(null);
    setMeta({ provider: "manuel", threshold: 0.6, predictionId: null, photos, notice: "Saisie manuelle : complétez les champs.", key: photoKey });
    setAnalysing(false);
    setStep(1);
  }

  async function analyse() {
    // Même jeu de photos et même précision qu'à la dernière analyse : rien à refaire.
    if (meta?.key === photoKey) return setStep(1);
    setError(null);
    setAnalysing(true);
    setStep(1);
    const started = Date.now();
    const ctrl = new AbortController();
    setAbort(ctrl);
    try {
      const r = await fetch("/api/ai/recognize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photoIds: photos.map((p) => p.id), context }),
        signal: ctrl.signal,
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Erreur");
      // Laisse le balayage se terminer une fois (lisibilité), sans bloquer au-delà.
      const wait = 900 - (Date.now() - started);
      if (wait > 0) await new Promise((res) => setTimeout(res, wait));
      const p: Prediction = d.prediction;
      setPred(p);
      setMeta({ provider: d.provider, threshold: d.threshold, predictionId: d.predictionId, photos, notice: d.notice, analysedIds: d.analysedPhotoIds, key: photoKey });
      if (d.provider !== "manuel") {
        setMaterial(p.matiere);
        if (p.forme) setForm(p.forme);
        setGrade(p.nuance_ou_essence ?? "");
        setCondition(p.etat);
        setWeight(p.poids_estime_kg.valeur != null ? Math.round(p.poids_estime_kg.valeur) : 0);
        setDimensions(p.dimensions_estimees ?? "");
        if (p.details?.conditionnement) setPackaging(p.details.conditionnement);
        const hit = aiDesignation(refs.defs, p.matiere, p.nuance_ou_essence);
        if (hit) {
          // Proposition de l'IA : toujours « estimé par l'IA — à confirmer », jamais une valeur certifiée.
          setSpecs((cur) => (cur[hit[0]] ? cur : { ...cur, [hit[0]]: hit[1] }));
          setProv((cur) => (cur[hit[0]] ? cur : { ...cur, [hit[0]]: "ia" }));
        }
      }
      setPrice("");
    } catch (e) {
      if (ctrl.signal.aborted) return;
      setError(e instanceof Error ? e.message : "Erreur");
      setStep(0);
    } finally {
      setAbort(null);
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
  const aiOn = !!meta && meta.provider !== "manuel" && !!pred;
  const champs = pred?.details?.champs;
  /** Champ à vérifier : confiance du champ sous le seuil (ou confiance globale faible si l'analyse n'en donne pas). */
  const lowField = (k: string) => (champs && k in champs ? champs[k] < threshold : lowConfidence);
  const providerLabel = meta?.provider === "gemini" ? "Gemini" : meta?.provider === "claude" ? "Claude" : "";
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

  const canNext = step === 1 ? !analysing && !!meta && weight > 0 : step === 3 ? effectivePrice > 0 : true;
  const designation = designationOf(specs, grade);

  return (
    <form action={action} onSubmit={() => localStorage.removeItem(DRAFT_KEY)} className="flex flex-col gap-5">
      <input type="hidden" name="photo_ids" value={JSON.stringify(photos.map((p) => p.id))} />
      <input type="hidden" name="ai_prediction" value={JSON.stringify(pred)} />
      <input type="hidden" name="prediction_id" value={meta?.predictionId ?? ""} />
      <input type="hidden" name="specs" value={JSON.stringify(specs)} />
      <input type="hidden" name="spec_provenance" value={JSON.stringify(prov)} />
      <input type="hidden" name="hazard_answers" value={JSON.stringify(Object.fromEntries(hazards.map((h) => [h.code, Boolean(hazard[h.code])])))} />

      <Stepper steps={STEPS} current={step} />

      {draft && step === 0 && (
        <Card className="flex flex-wrap items-center gap-3 border-accent/40">
          <Save aria-hidden className="h-5 w-5 text-accent" />
          <p className="flex-1 text-sm">
            Un brouillon du {new Date(draft.savedAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })} est disponible ({MATERIALS.find((m) => m.code === draft.material)?.label ?? draft.material}, {draft.weight} kg).
          </p>
          <Button type="button" variant="secondary" onClick={() => void resume(draft)}>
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
          <PhotoManager key={managerKey} initial={photos} onChange={setPhotos} />
          <Field label="Une précision ? (facultatif)" htmlFor="ctx" hint="Ex. « chutes de profilés S235 de 1 à 3 m, environ une palette »">
            <Input id="ctx" value={context} onChange={(e) => setContext(e.target.value)} />
          </Field>
          <Button type="button" onClick={analyse} disabled={photos.length === 0 || analysing}>
            <ScanLine aria-hidden className="h-4 w-4" /> {meta && meta.key !== photoKey ? "Relancer l'analyse" : meta ? "Continuer" : "Analyser mes photos"}
          </Button>
          <p className="text-xs text-text-3">
            Les photos (sans métadonnées ni position GPS) et votre précision sont envoyées à un prestataire d&apos;analyse (Google Gemini) pour pré-remplir
            l&apos;annonce ; jamais votre nom, SIRET ou adresse. <Link className="underline" href="/legal/confidentialite">En savoir plus</Link>
          </p>
        </Card>
      </section>

      {/* Étape 2 — Vérification IA */}
      <section hidden={step !== 1} aria-labelledby="st-ia" aria-busy={analysing}>
        {analysing ? (
          <ScanPreview src={photos[0]?.url} onManual={goManual} />
        ) : (
          meta && (
            <Card className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="st-ia" className="font-display text-lg font-bold">Vérifiez la proposition</h2>
                {aiOn ? (
                  <Badge tone={lowConfidence ? "warning" : "green"}>
                    <Sparkles aria-hidden className="h-3.5 w-3.5" /> Analyse IA {providerLabel}
                  </Badge>
                ) : (
                  <Badge tone="warning">Saisie manuelle</Badge>
                )}
              </div>
              {meta.notice && <Alert tone="info">{meta.notice}</Alert>}
              {aiOn && <ConfidenceMeter value={confidence} threshold={threshold} />}
              {lowConfidence && (
                <Alert>Confiance faible ou matière non reconnue : les champs surlignés sont à vérifier. Vous gardez la main sur chaque champ.</Alert>
              )}
              {aiOn && pred?.avertissements.map((w) => <Alert key={w}>{w}</Alert>)}
              {aiOn && pred?.details && pred.details.zones.length > 0 ? (
                <ZonesPreview photos={photos.filter((p) => !meta.analysedIds || meta.analysedIds.includes(p.id))} zones={pred.details.zones} />
              ) : (
                <div className="flex gap-2 overflow-x-auto">
                  {photos.map((p, i) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={p.id} src={p.url} alt={`Photo ${i + 1}`} className="h-20 w-20 rounded-lg border border-line object-cover" />
                  ))}
                </div>
              )}
              {aiOn && pred?.details && pred.details.questions.length > 0 && (
                <div className="rounded-lg border border-line bg-bg-1 p-3 text-sm">
                  <p className="mb-1 font-semibold">Pour préciser l&apos;annonce</p>
                  <ul className="list-disc space-y-0.5 pl-5 text-text-2">
                    {pred.details.questions.map((q) => <li key={q}>{q}</li>)}
                  </ul>
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <AiField ai={aiOn} low={lowField("matiere")} index={0}>
                  <Field label="Matière" htmlFor="material">
                    <Select id="material" name="material" value={material} onChange={(e) => setMaterial(e.target.value)}>
                      {MATERIALS.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}
                    </Select>
                  </Field>
                </AiField>
                <AiField ai={aiOn && !!pred?.forme} low={lowField("forme")} index={1}>
                  <Field label="Forme" htmlFor="form">
                    <Input id="form" name="form" list="forms" value={form} onChange={(e) => setForm(e.target.value)} />
                    <datalist id="forms">{FORMS.map((f) => <option key={f} value={f} />)}</datalist>
                  </Field>
                </AiField>
                <AiField ai={aiOn && !!pred?.nuance_ou_essence} low={lowField("nuance_ou_essence")} index={2}>
                  <Field label="Nuance / essence" htmlFor="grade" hint="Ex. S235, 304L, chêne, PEHD">
                    <Input id="grade" name="grade" value={grade} onChange={(e) => setGrade(e.target.value)} />
                  </Field>
                </AiField>
                <AiField ai={aiOn} low={lowField("etat")} index={3}>
                  <Field label="État" htmlFor="condition">
                    <Select id="condition" name="condition" value={condition} onChange={(e) => setCondition(e.target.value)}>
                      {CONDITIONS.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}
                    </Select>
                  </Field>
                </AiField>
                <AiField ai={aiOn && pred?.poids_estime_kg.valeur != null} low={lowField("poids")} index={4}>
                  <Field
                    label="Poids estimé (kg)"
                    htmlFor="w"
                    hint={
                      pred && aiOn && pred.poids_estime_kg.min != null
                        ? `Fourchette IA : ${pred.poids_estime_kg.min.toLocaleString("fr-FR")} – ${(pred.poids_estime_kg.max ?? pred.poids_estime_kg.min).toLocaleString("fr-FR")} kg${pred.details?.reperes.length ? ` (repères : ${pred.details.reperes.join(", ")})` : ""}. La pesée fera foi.`
                        : pred && aiOn
                          ? "Pas de repère d'échelle sur les photos : indiquez le poids. La pesée fera foi."
                          : "La pesée à la réception fera foi."
                    }
                  >
                    <Input id="w" name="estimated_weight_kg" type="number" min={1} required value={weight || ""} onChange={(e) => setWeight(Number(e.target.value))} />
                  </Field>
                </AiField>
                <AiField ai={aiOn && !!pred?.dimensions_estimees} low={lowField("dimensions_estimees")} index={5}>
                  <Field label="Dimensions" htmlFor="dim">
                    <Input id="dim" name="dimensions" value={dimensions} onChange={(e) => setDimensions(e.target.value)} />
                  </Field>
                </AiField>
              </div>
            </Card>
          )
        )}
      </section>

      {/* Étape 3 — Fiche technique */}
      <section hidden={step !== 2} aria-labelledby="st-fiche">
        <Card className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <ClipboardList aria-hidden className="h-5 w-5 text-accent" />
            <h2 id="st-fiche" className="font-display text-lg font-bold">Fiche technique — {MATERIALS.find((m) => m.code === material)?.label ?? material}</h2>
          </div>
          <p className="text-sm text-text-2">
            Plus la fiche est précise, plus l&apos;acheteur sait s&apos;il pourra utiliser la matière. Les champs <span className="text-accent">*</span> sont obligatoires pour publier ;
            les autres font progresser le score. Une valeur inconnue reste vide.
          </p>
          {(last || familyTemplates.length > 0) && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-bg-1 p-3 text-sm">
              <Copy aria-hidden className="h-4 w-4 text-text-2" />
              <span className="font-medium">Pré-remplir :</span>
              {last && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    if (last.form) setForm(last.form);
                    applySpecs(last.specs, last.spec_provenance, `Fiche du lot ${last.reference} reprise : les numéros de lot ou de coulée et les mesures propres à ce lot restent à vérifier.`);
                  }}
                >
                  Réutiliser la fiche du dernier lot{last.designation ? ` (${last.designation})` : ""}
                </Button>
              )}
              {familyTemplates.length > 0 && (
                <Select aria-label="Mes matières habituelles" defaultValue="" onChange={(e) => applyTemplate(e.target.value)} className="max-w-xs">
                  <option value="">Mes matières habituelles…</option>
                  {familyTemplates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </Select>
              )}
            </div>
          )}
          {prefillNote && <Alert tone="info">{prefillNote}</Alert>}
          <SpecForm
            defs={famDefs}
            family={material}
            grades={refs.grades}
            ranges={refs.ranges}
            specs={specs}
            provenance={prov}
            weightKg={weight}
            onChange={(s2, p2) => {
              setSpecs(s2);
              setProv(p2);
            }}
          />
          <p className="text-xs text-text-3">Certificat matière, rapport d&apos;analyse ou FDS : vous pourrez les joindre depuis la page du lot, ils feront passer la fiche en « Fiche certifiée ».</p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" name="publish" value="0" variant="secondary">
              <Save aria-hidden className="h-4 w-4" /> Compléter plus tard (brouillon)
            </Button>
          </div>
        </Card>
      </section>

      {/* Étape 4 — Prix */}
      <section hidden={step !== 3} aria-labelledby="st-prix">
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

      {/* Étape 5 — Aperçu acheteur */}
      <section hidden={step !== 4} aria-labelledby="st-apercu">
        <Card className="flex flex-col gap-4">
          <h2 id="st-apercu" className="font-display text-lg font-bold">Aperçu : la fiche telle que l&apos;acheteur la verra</h2>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <Row k="Matière" v={`${MATERIALS.find((m) => m.code === material)?.label ?? material}${designation ? ` — ${designation}` : ""}`} />
            <Row k="Forme / état" v={`${form} — ${CONDITIONS.find((m) => m.code === condition)?.label ?? condition}`} />
            <Row k="Poids estimé" v={`${weight.toLocaleString("fr-FR")} kg`} />
            <Row k="Prix" v={effectivePrice > 0 ? `${effectivePrice.toLocaleString("fr-FR")} €/t — ${totalCents != null ? eur(totalCents, { decimals: false }) : "—"}` : "—"} />
          </dl>
          <SpecSheet defs={famDefs} specs={specs} provenance={prov} score={completeness.score} label={completeness.label} limited={completeness.limited} />
        </Card>
      </section>

      {/* Étape 6 — Publier */}
      <section hidden={step !== 5} aria-labelledby="st-pub">
        <Card className="flex flex-col gap-4">
          <h2 id="st-pub" className="font-display text-lg font-bold">Publier</h2>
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

          <fieldset className="flex flex-col gap-2 rounded-xl border border-line p-3">
            <legend className="flex items-center gap-1.5 px-1 text-sm font-semibold">
              <ShieldAlert aria-hidden className="h-4 w-4 text-accent" /> Lot non dangereux
            </legend>
            <p className="text-xs text-text-2">La Bonne Chute est réservée aux chutes et déchets non dangereux. Répondez à chaque question.</p>
            {hazards.map((h) => (
              <div key={h.code} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-sm">{h.question}</span>
                <span className="flex gap-2" role="radiogroup" aria-label={h.question}>
                  {[["Non", false], ["Oui", true]].map(([l, v]) => (
                    <button key={String(l)} type="button" role="radio" aria-checked={Boolean(hazard[h.code]) === v} onClick={() => setHazard((c) => ({ ...c, [h.code]: v as boolean }))} className={clsx("min-h-10 min-w-16 rounded-[10px] border px-3 text-sm", Boolean(hazard[h.code]) === v ? (v ? "border-danger bg-danger/10 font-semibold text-danger" : "border-success bg-success/10 font-semibold text-success") : "border-line")}>
                      {String(l)}
                    </button>
                  ))}
                </span>
              </div>
            ))}
            {hazardYes.length > 0 && (
              <Alert tone="red">
                Publication impossible : ce lot relève d&apos;une filière adaptée aux déchets dangereux (prestataire agréé). La plateforme est réservée aux lots non dangereux.
                Voir l&apos;<Link className="underline" href="/legal/cgu">avertissement déchet / sous-produit</Link>.
              </Alert>
            )}
            <label className="mt-1 flex items-start gap-2 text-sm font-semibold">
              <input type="checkbox" name="non_dangerous" value="1" checked={nonDangerous} onChange={(e) => setNonDangerous(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[var(--accent)]" />
              Je déclare que ce lot ne contient pas de déchet dangereux.
            </label>
            <p className="text-xs text-text-3">Vous êtes responsable de l&apos;exactitude de la fiche. L&apos;acheteur peut ouvrir un litige de conformité si la matière reçue diffère de la fiche.</p>
          </fieldset>

          <label className="flex flex-wrap items-center gap-2 text-sm">
            <input type="checkbox" name="save_template" value="1" checked={saveTemplate} onChange={(e) => setSaveTemplate(e.target.checked)} className="h-5 w-5 accent-[var(--accent)]" />
            Enregistrer comme fiche modèle (« Mes matières habituelles »)
            {saveTemplate && <Input aria-label="Nom de la fiche modèle" name="template_name" value={templateName} placeholder={designation ? `Chutes ${designation}` : "Nom du modèle"} onChange={(e) => setTemplateName(e.target.value)} className="max-w-xs" />}
          </label>

          {missingRequired.length > 0 && (
            <Alert>
              Fiche technique incomplète : {missingRequired.map((e) => e.message.replace(/ : obligatoire$/, "")).join(", ")}.{" "}
              <button type="button" className="font-semibold underline" onClick={() => setStep(2)}>Compléter la fiche</button>
            </Alert>
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="submit" name="publish" value="1" className="flex-1" disabled={missingRequired.length > 0 || !nonDangerous || hazardYes.length > 0}>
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
          {step < 5 && (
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
function ScanPreview({ src, onManual }: { src?: string; onManual: () => void }) {
  const boxes = SCAN_BOXES;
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
        <ScanLine aria-hidden className="h-4 w-4 text-accent" /> Analyse en cours… matière, forme et poids (jusqu&apos;à 25 s)
      </p>
      <Button type="button" variant="ghost" onClick={onManual}>Remplir à la main sans attendre</Button>
    </Card>
  );
}

/** Zones détectées par l'analyse : cadres normalisés dessinés sur chaque photo analysée. */
function ZonesPreview({ photos, zones }: { photos: PhotoView[]; zones: NonNullable<Prediction["details"]>["zones"] }) {
  return (
    <div className="flex gap-2 overflow-x-auto" aria-label="Zones reconnues sur les photos">
      {photos.map((p, i) => (
        <figure key={p.id} className="relative h-28 w-36 shrink-0 overflow-hidden rounded-lg border border-line">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.url} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
          {zones
            .filter((z) => z.photo === i)
            .map((z, k) => (
              <span
                key={k}
                className="rise absolute rounded border-2 border-accent"
                style={{ left: `${z.x * 100}%`, top: `${z.y * 100}%`, width: `${z.w * 100}%`, height: `${z.h * 100}%`, animationDelay: `${k * 120}ms` }}
                title={z.label}
              />
            ))}
        </figure>
      ))}
    </div>
  );
}
