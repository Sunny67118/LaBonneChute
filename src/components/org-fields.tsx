"use client";
import { useState } from "react";
import { Field, Input } from "./ui";

/** Champs « entreprise » avec pré-remplissage depuis le SIRET (zéro saisie). */
export function OrgFields() {
  const [siret, setSiret] = useState("");
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [naf, setNaf] = useState("");
  const [status, setStatus] = useState<string | null>(null);

  async function lookup(v: string) {
    const s = v.replace(/\s/g, "");
    if (s.length !== 14) return;
    setStatus("Recherche dans l'annuaire des entreprises…");
    try {
      const r = await fetch(`/api/siret?siret=${s}`);
      const d = await r.json();
      if (d.found) {
        setName(d.name);
        setAddress([d.address].filter(Boolean).join(""));
        setNaf(d.naf ?? "");
        setStatus(d.active ? "Entreprise trouvée — vérifiez et corrigez si besoin." : "Attention : établissement fermé selon l'annuaire.");
      } else setStatus(d.error ?? "Non trouvée : complétez à la main (vérification manuelle par l'équipe).");
    } catch {
      setStatus("Annuaire indisponible : complétez à la main.");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Field label="SIRET (14 chiffres)" htmlFor="siret" hint={status ?? "Raison sociale, code NAF et adresse sont pré-remplis automatiquement."}>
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
      <Field label="Raison sociale" htmlFor="org_name"><Input id="org_name" name="org_name" required value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="Adresse de l'atelier (lieu d'enlèvement)" htmlFor="address"><Input id="address" name="address" required value={address} onChange={(e) => setAddress(e.target.value)} autoComplete="street-address" /></Field>
      <input type="hidden" name="naf" value={naf} />
      <div className="flex flex-col gap-2">
        <span className="text-sm font-semibold">Vous souhaitez…</span>
        <label className="flex items-center gap-2"><input type="checkbox" name="can_sell" defaultChecked className="h-5 w-5" /> Vendre mes chutes</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="can_buy" className="h-5 w-5" /> Acheter de la matière</label>
      </div>
    </div>
  );
}
