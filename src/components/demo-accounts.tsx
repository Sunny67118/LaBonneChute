"use client";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, FlaskConical } from "lucide-react";
import clsx from "clsx";

const ACCOUNTS = [
  { email: "vendeur@demo", label: "Vendeur", who: "Métallerie Kléber (Strasbourg)", tone: "bg-accent-sell" },
  { email: "acheteur@demo", label: "Acheteur", who: "Atelier Fabrik'Est (Haguenau)", tone: "bg-accent-buy" },
  { email: "mixte@demo", label: "Les deux", who: "Menuiserie-Serrurerie du Ried : vend de l'acier, achète du bois", tone: "bg-[linear-gradient(90deg,var(--accent-sell)_50%,var(--accent-buy)_50%)]" },
  { email: "connecte@demo", label: "Connecté", who: "Atelier Rhin Connecté : formule Connecté, prévisions d'approvisionnement (jeu étendu)", tone: "bg-accent" },
  { email: "admin@demo", label: "Admin", who: "Équipe La Bonne Chute", tone: "bg-text-3" },
];

/** Panneau repliable des comptes de démonstration : un clic remplit le formulaire (environnement de démo uniquement). */
export function DemoAccounts() {
  const [open, setOpen] = useState(false);
  function fill(email: string) {
    const e = document.getElementById("email") as HTMLInputElement | null;
    const p = document.getElementById("password") as HTMLInputElement | null;
    if (e) e.value = email;
    if (p) p.value = "demo1234";
    (document.getElementById("login-submit") as HTMLButtonElement | null)?.focus();
  }
  return (
    <div className="rounded-2xl border border-dashed border-line bg-bg-1/60">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-2 p-3 text-left text-sm">
        <FlaskConical aria-hidden className="h-4 w-4 text-accent" />
        <span className="flex-1 font-semibold">Comptes de démonstration</span>
        <span className="text-xs text-text-3">mot de passe demo1234</span>
        <ChevronDown aria-hidden className={clsx("h-4 w-4 transition-transform", open && "rotate-180")} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.ul initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22 }} className="overflow-hidden px-3">
            {ACCOUNTS.map((a) => (
              <li key={a.email} className="pb-2">
                <button type="button" onClick={() => fill(a.email)} className="flex w-full items-center gap-3 rounded-xl border border-line bg-bg-2 p-2.5 text-left text-sm hover:border-line-strong">
                  <span aria-hidden className={clsx("h-8 w-1.5 rounded-full", a.tone)} />
                  <span className="flex-1">
                    <span className="block font-semibold">{a.label} <code className="ml-1 text-xs font-normal text-text-2">{a.email}</code></span>
                    <span className="block text-xs text-text-3">{a.who}</span>
                  </span>
                  <span className="text-xs text-accent">Remplir</span>
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
