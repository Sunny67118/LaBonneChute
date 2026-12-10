"use client";
import { useState, useTransition } from "react";
import { ScanText, Sparkles } from "lucide-react";
import { Alert, Button } from "@/components/ui";
import { SpecForm } from "./spec-form";
import type { FieldDef, PlausibilityRange, ProvenanceMap, RefGrade, Specs } from "@/lib/specs";
import type { ExtractProposal } from "@/server/lot-documents";

/** Édition de la fiche d'un lot existant (nouvelle version à chaque enregistrement). */
export function LotSpecEditor({
  lotId,
  action,
  defs,
  family,
  grades,
  ranges,
  initialSpecs,
  initialProv,
  hasConfirmedCertificate,
  weightKg,
}: {
  lotId: string;
  action: (fd: FormData) => void;
  defs: FieldDef[];
  family: string;
  grades: RefGrade[];
  ranges: PlausibilityRange[];
  initialSpecs: Specs;
  initialProv: ProvenanceMap;
  hasConfirmedCertificate: boolean;
  weightKg: number;
}) {
  const [specs, setSpecs] = useState(initialSpecs);
  const [prov, setProv] = useState(initialProv);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="id" value={lotId} />
      <input type="hidden" name="specs" value={JSON.stringify(specs)} />
      <input type="hidden" name="spec_provenance" value={JSON.stringify(prov)} />
      <SpecForm
        defs={defs}
        family={family}
        grades={grades}
        ranges={ranges}
        specs={specs}
        provenance={prov}
        weightKg={weightKg}
        hasConfirmedCertificate={hasConfirmedCertificate}
        onChange={(s, p) => {
          setSpecs(s);
          setProv(p);
        }}
      />
      <Button type="submit">Enregistrer la fiche</Button>
    </form>
  );
}

/**
 * Lecture assistée d'une photo de certificat / marquage : les valeurs proposées sont marquées « estimé par l'IA —
 * à confirmer » et ne sont enregistrées qu'après validation explicite du vendeur (jamais en « Certificat joint »).
 */
export function ExtractButton({
  lotId,
  docId,
  extract,
  apply,
  currentSpecs,
  currentProv,
  family,
}: {
  lotId: string;
  docId: string;
  extract: (docId: string) => Promise<{ proposal: ExtractProposal | null; notice: string | null; error?: string }>;
  apply: (fd: FormData) => void;
  currentSpecs: Specs;
  currentProv: ProvenanceMap;
  family: string;
}) {
  const [pending, start] = useTransition();
  const [res, setRes] = useState<{ proposal: ExtractProposal | null; notice: string | null; error?: string } | null>(null);
  const p = res?.proposal;
  const desigKey = family === "aluminium" ? "alliage" : family === "cuivre_laiton" ? "designation" : "nuance";
  const merged = (() => {
    if (!p) return null;
    const s: Specs = { ...currentSpecs };
    const pr: ProvenanceMap = { ...currentProv };
    const put = (k: string, v: unknown) => {
      if (v == null) return;
      s[k] = v;
      pr[k] = "ia";
    };
    put(desigKey, p.nuance);
    put("norme_reference", p.norme);
    if (p.numero_coulee) s.numero_coulee = p.numero_coulee;
    const comp = Object.fromEntries(p.composition.filter((c) => c.valeur != null).map((c) => [c.element, { min: c.valeur, max: c.valeur }]));
    if (Object.keys(comp).length) put("composition", comp);
    if (p.limite_elastique_mpa != null) put("limite_elastique", { min: p.limite_elastique_mpa, max: p.limite_elastique_mpa });
    if (p.resistance_traction_mpa != null) put("resistance_traction", { min: p.resistance_traction_mpa, max: p.resistance_traction_mpa });
    if (p.allongement_pct != null) put("allongement", p.allongement_pct);
    return { s, pr };
  })();
  return (
    <div className="flex flex-col gap-2">
      <Button type="button" variant="ghost" disabled={pending} onClick={() => start(async () => setRes(await extract(docId)))}>
        <ScanText aria-hidden className="h-4 w-4" /> {pending ? "Lecture en cours…" : "Lire avec l'IA"}
      </Button>
      {res?.error && <Alert tone="red">{res.error}</Alert>}
      {res?.notice && <Alert tone="info">{res.notice}</Alert>}
      {p && merged && (
        <div className="rounded-lg border border-warning/40 bg-warning/8 p-3 text-sm">
          <p className="mb-1 flex items-center gap-1.5 font-semibold"><Sparkles aria-hidden className="h-4 w-4" /> Propositions de l&apos;IA — à confirmer</p>
          <ul className="list-disc pl-5">
            {p.nuance && <li>Nuance : {p.nuance}</li>}
            {p.numero_coulee && <li>Coulée : {p.numero_coulee}</li>}
            {p.composition.filter((c) => c.valeur != null).length > 0 && <li>Composition : {p.composition.filter((c) => c.valeur != null).map((c) => `${c.element} ${c.valeur} %`).join(", ")}</li>}
            {p.limite_elastique_mpa != null && <li>Limite d&apos;élasticité : {p.limite_elastique_mpa} MPa</li>}
            {p.resistance_traction_mpa != null && <li>Résistance : {p.resistance_traction_mpa} MPa</li>}
            {p.avertissements.map((w) => <li key={w} className="text-warning">{w}</li>)}
          </ul>
          <form action={apply} className="mt-2">
            <input type="hidden" name="id" value={lotId} />
            <input type="hidden" name="specs" value={JSON.stringify(merged.s)} />
            <input type="hidden" name="spec_provenance" value={JSON.stringify(merged.pr)} />
            <Button type="submit" variant="secondary">Appliquer à la fiche (provenance « estimé par l&apos;IA »)</Button>
          </form>
        </div>
      )}
    </div>
  );
}
