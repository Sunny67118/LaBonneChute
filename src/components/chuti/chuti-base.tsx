"use client";
import { useEffect, useId, useRef, type ComponentType } from "react";
import { Check, CircleAlert, CircleHelp, CloudOff } from "lucide-react";
import { ChutiDefs, ChutiHead, CHUTI_HEAD_VIEWBOX, CHUTI_VIEWBOX } from "./chuti-head.generated";
import "./chuti.css";

/**
 * Chuti, la cigogne assistante — dessin officiel (public/brand/mascotte/chuti.svg) utilisé TEL QUEL.
 * Les états sont réalisés uniquement par transformations de groupes (CSS) et superpositions d'icônes de la
 * bibliothèque du projet (lucide), jamais en redessinant le personnage. Voir docs/AGENT.md.
 */
export type ChutiVariant = "full" | "avatar" | "bubble" | "mini";
export type ChutiState = "idle" | "hello" | "listening" | "thinking" | "answering" | "happy" | "sorry" | "alert" | "offline";

export const CHUTI_ALT = "Chuti, la cigogne assistante de La Bonne Chute";

const DEFAULT_SIZE: Record<ChutiVariant, number> = { full: 160, avatar: 48, bubble: 60, mini: 24 };

export interface ChutiProps {
  variant?: ChutiVariant;
  state?: ChutiState;
  /** Largeur en px (la hauteur suit les proportions d'origine 420 × 460 pour « full »). */
  size?: number;
  /** true quand un libellé voisin nomme déjà Chuti (image décorative). */
  decorative?: boolean;
  /** Version allégée, sans filtres d'ombre (défaut : automatique sous 64 px). */
  lite?: boolean;
  /** Pastille de notification (variante bubble). */
  badge?: boolean;
  className?: string;
}

/** Rendu commun ; `Body` (corps pleine taille) n'est fourni que par <Chuti /> pour garder l'avatar léger. */
export function ChutiBase({
  variant = "full",
  state = "idle",
  size,
  decorative = false,
  lite,
  badge,
  className,
  Body,
}: ChutiProps & { Body?: ComponentType<{ uid: string; lite?: boolean }> }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const ref = useRef<HTMLSpanElement>(null);
  // Pas d'animation en boucle hors écran.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => el.setAttribute("data-chuti-visible", String(Boolean(e?.isIntersecting))));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const w = size ?? DEFAULT_SIZE[variant];
  const headOnly = variant !== "full" || !Body;
  const isLite = lite ?? (headOnly || w < 64);
  const viewBox = headOnly ? CHUTI_HEAD_VIEWBOX : CHUTI_VIEWBOX;
  const h = headOnly ? w : Math.round((w * 460) / 420);
  const a11y = decorative ? { "aria-hidden": true as const } : { role: "img" as const, "aria-label": CHUTI_ALT };
  const overlay = OVERLAY[state];
  const iconSize = Math.max(10, Math.round(w * (headOnly ? 0.36 : 0.2)));

  return (
    <span
      ref={ref}
      className={`chuti chuti-v-${variant} chuti-s-${state} ${className ?? ""}`}
      data-chuti-state={state}
      data-chuti-variant={variant}
      style={{ width: w, height: h }}
      {...a11y}
    >
      <span className={headOnly ? "chuti-disc" : "chuti-stage"}>
        <svg viewBox={viewBox} width="100%" height="100%" focusable="false" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
          <ChutiDefs uid={uid} lite={isLite} />
          {!headOnly && Body && <Body uid={uid} lite={isLite} />}
          <ChutiHead uid={uid} lite={isLite} />
        </svg>
      </span>
      {overlay && variant !== "mini" && (
        <span className={`chuti-overlay chuti-overlay-${state}`} aria-hidden="true" style={{ width: iconSize + 6, height: iconSize + 6 }}>
          {overlay === "dots" ? (
            <span className="chuti-dots">
              <i />
              <i />
              <i />
            </span>
          ) : (
            (() => {
              const Icon = overlay;
              return <Icon size={iconSize} strokeWidth={2.5} />;
            })()
          )}
        </span>
      )}
      {badge && variant === "bubble" && <span className="chuti-badge" aria-hidden="true" />}
    </span>
  );
}

const OVERLAY: Partial<Record<ChutiState, typeof Check | "dots">> = {
  thinking: "dots",
  happy: Check,
  sorry: CircleHelp,
  alert: CircleAlert,
  offline: CloudOff,
};
