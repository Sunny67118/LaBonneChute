"use client";
import { useRef, useState } from "react";
import clsx from "clsx";
import { BadgeCheck, Loader2, SearchX } from "lucide-react";
import { Field, Input } from "./ui";

/** Remplit un champ caractère par caractère (≈ 450 ms), instantané en mouvement réduit. */
function typeInto(value: string, set: (v: string) => void) {
  if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches || !value) return set(value);
  const start = performance.now();
  const total = 450;
  const step = (t: number) => {
    const k = Math.min(1, (t - start) / total);
    set(value.slice(0, Math.ceil(value.length * k)));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Champs « entreprise » avec pré-remplissage animé depuis le SIRET (zéro saisie). */
export function OrgFields({ withMode = true, onFound }: { withMode?: boolean; onFound?: (name: string) => void }) {
  const [siret, setSiret] = useState("");
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [naf, setNaf] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "found" | "closed" | "missing">("idle");
  const [status, setStatus] = useState<string | null>(null);
  const last = useRef("");

  async function lookup(v: string) {
    const s = v.replace(/\s/g, "");
    if (s.length !== 14 || s === last.current) return;
    last.current = s;
    setState("loading");
    setStatus("Recherche dans l'annuaire des entreprises…");
    try {
      const r = await fetch(`/api/siret?siret=${s}`);
      const d = await r.json();
      if (d.found) {
        typeInto(d.name ?? "", setName);
        setTimeout(() => typeInto([d.address].filter(Boolean).join(""), setAddress), 150);
        setNaf(d.naf ?? "");
        setState(d.active ? "found" : "closed");
        setStatus(d.active ? "Entreprise trouvée — vérifiez et corrigez si besoin." : "Attention : établissement fermé selon l'annuaire.");
        onFound?.(d.name ?? "");
      } else {
        setState("missing");
        setStatus(d.error ?? "Non trouvée : complétez à la main (vérification manuelle par l'équipe).");
      }
    } catch {
      setState("missing");
      setStatus("Annuaire indisponible : complétez à la main.");
    }
  }

  const prefilled = state === "found" || state === "closed";
  return (
    <div className="flex flex-col gap-4">
      <Field
        label="SIRET (14 chiffres)"
        htmlFor="siret"
        hint={
          <span className={clsx("inline-flex items-center gap-1.5", state === "found" && "text-success", (state === "closed" || state === "missing") && "text-warning")} role="status">
            {state === "loading" && <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" />}
            {state === "found" && <BadgeCheck aria-hidden className="h-3.5 w-3.5" />}
            {state === "missing" && <SearchX aria-hidden className="h-3.5 w-3.5" />}
            {status ?? "Raison sociale, code NAF et adresse sont pré-remplis automatiquement."}
          </span>
        }
      >
        <Input
          id="siret"
          name="siret"
          inputMode="numeric"
          required
          value={siret}
          onChange={(e) => {
            setSiret(e.target.value);
            lookup(e.target.value);
          }}
          placeholder="123 456 789 00012"
        />
      </Field>
      <Field label="Raison sociale" htmlFor="org_name">
        <Input id="org_name" name="org_name" required value={name} onChange={(e) => setName(e.target.value)} className={clsx(prefilled && "border-success/50 transition-colors")} />
      </Field>
      <Field label="Adresse de l'atelier (lieu d'enlèvement)" htmlFor="address">
        <Input id="address" name="address" required value={address} onChange={(e) => setAddress(e.target.value)} autoComplete="street-address" className={clsx(prefilled && "border-success/50 transition-colors")} />
      </Field>
      <input type="hidden" name="naf" value={naf} />
      {withMode && (
        <div className="flex flex-col gap-2">
          <span className="text-sm font-semibold">Vous souhaitez…</span>
          <label className="flex items-center gap-2"><input type="checkbox" name="can_sell" defaultChecked className="h-5 w-5" /> Vendre mes chutes</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="can_buy" className="h-5 w-5" /> Acheter de la matière</label>
        </div>
      )}
    </div>
  );
}
