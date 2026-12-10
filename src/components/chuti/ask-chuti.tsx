"use client";
import { ChutiAvatar } from "./chuti-avatar";
import type { ChutiAsk } from "./types";

/** Ouvre le panneau de Chuti avec une question pré-remplie et le contexte joint. */
export function askChuti(ask: ChutiAsk) {
  window.dispatchEvent(new CustomEvent<ChutiAsk>("chuti:ask", { detail: ask }));
}

/** Suggestion proactive (au plus une par session, refusable) : ex. erreurs d'import répétées. */
export function suggestChuti(text: string, question: string) {
  window.dispatchEvent(new CustomEvent("chuti:tip", { detail: { text, question } }));
}

/** Bouton contextuel « Demander à Chuti » (champ de fiche, verdict, statut de transaction, erreur d'import). */
export function AskChuti({ question, topic, step, label = "Demander à Chuti", compact = false, className }: ChutiAsk & { label?: string; compact?: boolean; className?: string }) {
  return (
    <button
      type="button"
      onClick={() => askChuti({ question, topic, step })}
      className={`inline-flex items-center gap-1.5 rounded-full border border-line px-2 py-1 text-xs font-medium text-text-2 transition hover:border-line-strong hover:text-text-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${className ?? ""}`}
      aria-label={compact ? `${label} : ${question}` : undefined}
      title={compact ? label : undefined}
    >
      <ChutiAvatar variant="mini" size={18} decorative />
      {!compact && <span>{label}</span>}
    </button>
  );
}
