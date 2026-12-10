"use client";
import dynamic from "next/dynamic";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { ChutiAvatar } from "./chuti-avatar";
import type { ChutiState } from "./chuti-base";
import type { ChutiAsk, ChutiPublicConfig } from "./types";

/**
 * Bouton flottant de Chuti (§ Q2) : SEULE partie chargée sur toutes les pages (léger : avatar sans filtres).
 * Le panneau de conversation est chargé à la demande (découpage du code), au premier clic.
 * Jamais d'ouverture automatique ; « Bonjour » discret une seule fois (mémorisé) ; au plus UNE suggestion
 * proactive par session, refusable et désactivable dans le profil.
 */
const ChutiPanel = dynamic(() => import("./panel"), { ssr: false });

const HELLO_KEY = "lbc_chuti_hello";
const TIP_SESSION_KEY = "lbc_chuti_tip";
const TIP_OFF_KEY = "lbc_chuti_tips_off";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Contexte de page non sensible déduit de l'adresse (et de l'attribut data-agent-step si présent). */
export function pageContext(pathname: string, sp: URLSearchParams | null) {
  const seg = pathname.split("/").filter(Boolean);
  const idAfter = (k: string) => {
    const i = seg.indexOf(k);
    return i >= 0 && UUID.test(seg[i + 1] ?? "") ? seg[i + 1]! : null;
  };
  const filters: Record<string, string> = {};
  for (const k of ["matiere", "material", "forme", "form", "rayon", "radius", "tri", "sort", "statut", "status", "vue"]) {
    const v = sp?.get(k);
    if (v) filters[k] = v.slice(0, 60);
  }
  const step = typeof document !== "undefined" ? document.querySelector("[data-agent-step]")?.getAttribute("data-agent-step")?.slice(0, 80) ?? null : null;
  return {
    path: pathname,
    mode: pathname.startsWith("/app/vendre") ? ("sell" as const) : pathname.startsWith("/app/acheter") ? ("buy" as const) : null,
    step,
    lotId: idAfter("lots") ?? idAfter("catalogue"),
    needId: idAfter("approvisionnement"),
    flowId: idAfter("sources") ?? idAfter("flux"),
    filters,
  };
}

export function ChutiLauncher() {
  const pathname = usePathname() ?? "/";
  const sp = useSearchParams();
  const [config, setConfig] = useState<ChutiPublicConfig | null>(null);
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [bubble, setBubble] = useState<string | null>(null);
  const [tip, setTip] = useState<{ text: string; question: string } | null>(null);
  const [state, setState] = useState<ChutiState>("idle");
  const [hidden, setHidden] = useState(false);
  const [pendingAsk, setPendingAsk] = useState<ChutiAsk | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const mode = pathname.startsWith("/app/vendre") ? "sell" : pathname.startsWith("/app/acheter") ? "buy" : "";

  // « Bonjour » : une seule fois par navigateur, discret, disparaît seul
  const sayHelloOnce = useCallback((text: string) => {
    try {
      if (localStorage.getItem(HELLO_KEY)) return;
      localStorage.setItem(HELLO_KEY, "1");
    } catch {
      return;
    }
    setState("hello");
    setBubble(text);
    setTimeout(() => setState((s) => (s === "hello" ? "idle" : s)), 1600);
    setTimeout(() => setBubble(null), 6000);
  }, []);

  useEffect(() => {
    let alive = true;
    fetch(`/api/agent/config?path=${encodeURIComponent(pathname)}&mode=${mode}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((c: ChutiPublicConfig | null) => {
        if (!alive) return;
        setConfig(c);
        if (c?.enabled) sayHelloOnce(c.bubble);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [pathname, mode, sayHelloOnce]);

  const showTip = useCallback(
    (text: string, question: string) => {
      if (!config?.tips || open) return;
      try {
        if (sessionStorage.getItem(TIP_SESSION_KEY) || localStorage.getItem(TIP_OFF_KEY)) return;
        sessionStorage.setItem(TIP_SESSION_KEY, "1");
      } catch {
        return;
      }
      setTip({ text, question });
    },
    [config?.tips, open],
  );

  // Suggestions proactives (3 cas seulement) : premier passage sur Déclarer, abandon d'une étape > 30 s, erreurs d'import répétées
  useEffect(() => {
    if (!config?.tips) return;
    if (pathname === "/app/vendre/declarer") {
      let first = false;
      try {
        first = !localStorage.getItem("lbc_chuti_seen_declarer");
        localStorage.setItem("lbc_chuti_seen_declarer", "1");
      } catch {
        /* stockage indisponible */
      }
      if (first) {
        const t = setTimeout(() => showTip("Première déclaration ? Je peux vous guider pas à pas.", "Comment déclarer un lot ?"), 4000);
        return () => clearTimeout(t);
      }
      let timer = setTimeout(() => showTip("Besoin d'aide pour cette étape ?", "Que dois-je remplir à cette étape ?"), 30_000);
      const reset = () => {
        clearTimeout(timer);
        timer = setTimeout(() => showTip("Besoin d'aide pour cette étape ?", "Que dois-je remplir à cette étape ?"), 30_000);
      };
      window.addEventListener("keydown", reset);
      window.addEventListener("pointerdown", reset);
      return () => {
        clearTimeout(timer);
        window.removeEventListener("keydown", reset);
        window.removeEventListener("pointerdown", reset);
      };
    }
  }, [pathname, config?.tips, showTip]);

  useEffect(() => {
    const onTip = (e: Event) => {
      const d = (e as CustomEvent<{ text: string; question: string }>).detail;
      if (d?.text) showTip(d.text, d.question);
    };
    const onAsk = (e: Event) => {
      const d = (e as CustomEvent<ChutiAsk>).detail;
      if (!d?.question) return;
      setPendingAsk({ ...d, nonce: Date.now() });
      setLoaded(true);
      setOpen(true);
      setTip(null);
    };
    window.addEventListener("chuti:tip", onTip);
    window.addEventListener("chuti:ask", onAsk);
    return () => {
      window.removeEventListener("chuti:tip", onTip);
      window.removeEventListener("chuti:ask", onAsk);
    };
  }, [showTip]);

  // Mobile : le bouton s'efface quand le clavier est ouvert (champ de saisie actif)
  useEffect(() => {
    const small = () => window.matchMedia("(max-width: 1023px)").matches;
    const onIn = (e: FocusEvent) => {
      const t = e.target as HTMLElement | null;
      if (small() && t && !t.closest("[data-chuti-panel]") && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) setHidden(true);
    };
    const onOut = () => setHidden(false);
    window.addEventListener("focusin", onIn);
    window.addEventListener("focusout", onOut);
    return () => {
      window.removeEventListener("focusin", onIn);
      window.removeEventListener("focusout", onOut);
    };
  }, []);

  if (!config?.enabled) return null;
  const inApp = pathname.startsWith("/app");
  const close = () => {
    setOpen(false);
    setState("idle");
    requestAnimationFrame(() => btnRef.current?.focus());
  };

  return (
    <>
      {!open && !hidden && (
        <div className={`chuti-launcher fixed right-3 z-[80] flex flex-col items-end gap-2 lg:right-6 ${inApp ? "bottom-[calc(76px+env(safe-area-inset-bottom))] lg:bottom-6" : "bottom-[calc(16px+env(safe-area-inset-bottom))] lg:bottom-6"}`}>
          {(tip || bubble) && (
            <div role="status" className="glass elevated relative max-w-64 rounded-2xl border border-line px-3 py-2 text-sm">
              {tip ? (
                <>
                  <button
                    type="button"
                    className="text-left underline-offset-2 hover:underline"
                    onClick={() => {
                      setPendingAsk({ question: tip.question, nonce: Date.now() });
                      setLoaded(true);
                      setOpen(true);
                      setTip(null);
                    }}
                  >
                    {tip.text}
                  </button>
                  <div className="mt-1 flex gap-3 text-xs text-text-2">
                    <button type="button" className="underline" onClick={() => setTip(null)}>Plus tard</button>
                    <button
                      type="button"
                      className="underline"
                      onClick={() => {
                        try {
                          localStorage.setItem(TIP_OFF_KEY, "1");
                        } catch {
                          /* ignoré */
                        }
                        setTip(null);
                      }}
                    >
                      Ne plus afficher
                    </button>
                  </div>
                </>
              ) : (
                <span>{bubble}</span>
              )}
              {tip && (
                <button type="button" aria-label="Fermer la suggestion" className="absolute right-1 top-1 rounded p-0.5 text-text-3 hover:text-text-1" onClick={() => setTip(null)}>
                  <X size={14} aria-hidden />
                </button>
              )}
            </div>
          )}
          <button
            ref={btnRef}
            type="button"
            data-agent-anchor="chuti-bouton"
            aria-label={`Ouvrir ${config.name}, l'assistant IA`}
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={() => {
              setLoaded(true);
              setOpen(true);
              setTip(null);
              setBubble(null);
            }}
            onMouseEnter={() => setLoaded(true)}
            className="grid h-[60px] w-[60px] place-items-center rounded-full bg-bg-2 shadow-[0_10px_30px_-10px_rgb(15_23_42/0.45)] ring-1 ring-line transition hover:scale-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent active:scale-95"
          >
            <ChutiAvatar variant="bubble" size={56} state={state} decorative badge={!!tip} />
          </button>
        </div>
      )}
      {loaded && (
        <ChutiPanel
          open={open}
          config={config}
          context={pageContext(pathname, sp ? new URLSearchParams(sp.toString()) : null)}
          ask={pendingAsk}
          onClose={close}
          onState={setState}
        />
      )}
    </>
  );
}
