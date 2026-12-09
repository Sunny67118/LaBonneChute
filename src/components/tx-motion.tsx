"use client";
import { motion, useReducedMotion } from "motion/react";
import clsx from "clsx";
import { Check, FileCheck2, FileText } from "lucide-react";
import { duration, ease, spring } from "@/lib/motion";

export type EscrowState = "pending" | "held" | "released" | "refunded";

const ESCROW_TEXT: Record<EscrowState, { title: string; body: string }> = {
  pending: { title: "En attente de paiement", body: "Le lot est réservé deux heures." },
  held: { title: "Fonds sécurisés", body: "L'argent est retenu jusqu'à la réception et la pesée." },
  released: { title: "Paiement libéré", body: "Le vendeur a reçu son virement." },
  refunded: { title: "Remboursement effectué", body: "Tout ou partie du montant a été restitué." },
};

/**
 * Cadenas du séquestre : se ferme quand les fonds sont retenus, s'ouvre à la libération.
 * L'anse (shackle) est un chemin SVG animé ; aucune donnée ne transite côté client.
 */
export function EscrowLock({ state }: { state: EscrowState }) {
  const reduce = useReducedMotion();
  const open = state === "released" || state === "refunded" || state === "pending";
  const color = state === "released" ? "var(--success)" : state === "held" ? "var(--accent)" : "var(--text-3)";
  const t = ESCROW_TEXT[state];
  return (
    <div className="flex items-center gap-4" role="status">
      <div className="relative grid h-16 w-16 shrink-0 place-items-center rounded-2xl border border-line bg-bg-1">
        <svg viewBox="0 0 48 48" className="h-10 w-10" aria-hidden>
          <motion.path
            d="M15 22 V15 a9 9 0 0 1 18 0 V22"
            fill="none"
            stroke={color}
            strokeWidth="3.5"
            strokeLinecap="round"
            initial={reduce ? false : { y: open ? 0 : -6, rotate: 0 }}
            animate={{ y: open ? -5 : 0, rotate: open ? -14 : 0 }}
            style={{ originX: "33px", originY: "22px" }}
            transition={reduce ? { duration: 0.12 } : { ...spring, delay: 0.25 }}
          />
          <rect x="10" y="22" width="28" height="20" rx="5" fill={color} opacity="0.18" stroke={color} strokeWidth="2.5" />
          <circle cx="24" cy="31" r="2.6" fill={color} />
          <rect x="23" y="32" width="2" height="5" rx="1" fill={color} />
        </svg>
        {state === "released" && (
          <motion.span
            className="absolute -right-1.5 -top-1.5 grid h-6 w-6 place-items-center rounded-full bg-success text-on-accent"
            initial={reduce ? false : { scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ ...spring, delay: 0.6 }}
          >
            <Check aria-hidden className="h-3.5 w-3.5" />
          </motion.span>
        )}
      </div>
      <div>
        <p className="font-display font-semibold">{t.title}</p>
        <p className="text-sm text-text-2">{t.body}</p>
      </div>
    </div>
  );
}

/** Anneau de réussite (fin de transaction) : trait dessiné puis coche. */
export function SuccessRing({ label, sub }: { label: string; sub?: string }) {
  const reduce = useReducedMotion();
  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 64 64" className="h-16 w-16 shrink-0" aria-hidden>
        <circle cx="32" cy="32" r="28" fill="none" stroke="var(--line)" strokeWidth="4" />
        <motion.circle
          cx="32"
          cy="32"
          r="28"
          fill="none"
          stroke="var(--success)"
          strokeWidth="4"
          strokeLinecap="round"
          transform="rotate(-90 32 32)"
          initial={reduce ? false : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.7, ease: ease.standard }}
        />
        <motion.path
          d="M21 33 l7 7 l15 -16"
          fill="none"
          stroke="var(--success)"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={reduce ? false : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.35, delay: 0.6, ease: ease.enter }}
        />
      </svg>
      <div>
        <p className="font-display text-lg font-semibold text-success">{label}</p>
        {sub && <p className="text-sm text-text-2">{sub}</p>}
      </div>
    </div>
  );
}

export interface DocItem {
  id: string;
  label: string;
  number: string;
  href: string;
  badge?: string;
}

/** Documents empilés qui se déploient en cascade, chacun coché. */
export function DocStack({ docs }: { docs: DocItem[] }) {
  const reduce = useReducedMotion();
  return (
    <ul className="flex flex-col gap-2">
      {docs.map((d, i) => (
        <motion.li
          key={d.id}
          initial={reduce ? false : { opacity: 0, y: -14 * (i + 1), scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: duration.base, ease: ease.enter, delay: 0.08 * i }}
        >
          <a
            href={d.href}
            target="_blank"
            rel="noreferrer"
            className={clsx("lift group flex items-center gap-3 rounded-xl border border-line bg-bg-1 p-3 text-sm hover:border-line-strong")}
          >
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-bg-3 text-text-2 group-hover:text-accent">
              <FileText aria-hidden className="h-4.5 w-4.5" />
            </span>
            <span className="flex-1">
              <span className="block font-semibold">{d.label}</span>
              <span className="tabular block text-xs text-text-3">
                {d.number}
                {d.badge && ` · ${d.badge}`}
              </span>
            </span>
            <FileCheck2 aria-label="Généré" className="h-4.5 w-4.5 text-success" />
          </a>
        </motion.li>
      ))}
    </ul>
  );
}
