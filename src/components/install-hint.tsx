"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Download, Share, SquarePlus, X } from "lucide-react";
import { Button } from "./ui";

interface BIPEvent extends Event {
  prompt: () => Promise<void>;
}
const KEY = "lbc_install_hint_dismissed";
const noop = () => () => {};

/**
 * Aide à l'installation de la PWA (mobile uniquement) : bouton natif sur Android/Chrome,
 * explication en 2 étapes sur Safari iOS (pas d'invite automatique). Masquée si déjà installée ou refusée.
 */
export function InstallHint() {
  const env = useSyncExternalStore(
    noop,
    () => {
      const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      return `${standalone ? 1 : 0}${ios ? 1 : 0}${localStorage.getItem(KEY) ? 1 : 0}`;
    },
    () => "100",
  );
  const [evt, setEvt] = useState<BIPEvent | null>(null);
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    const on = (e: Event) => {
      e.preventDefault();
      setEvt(e as BIPEvent);
    };
    window.addEventListener("beforeinstallprompt", on);
    return () => window.removeEventListener("beforeinstallprompt", on);
  }, []);
  const [standalone, ios, dismissed] = env.split("").map((c) => c === "1");
  if (standalone || dismissed || closed || (!ios && !evt)) return null;
  const close = () => {
    localStorage.setItem(KEY, "1");
    setClosed(true);
  };
  return (
    <div className="relative flex flex-col gap-2 rounded-2xl border border-line bg-bg-2 p-4 text-sm lg:hidden" role="region" aria-label="Installer l'application">
      <button type="button" onClick={close} aria-label="Masquer l'aide à l'installation" className="absolute right-2 top-2 grid h-9 w-9 place-items-center rounded-full text-text-3">
        <X aria-hidden className="h-4 w-4" />
      </button>
      <p className="font-semibold">Installez La Bonne Chute sur votre téléphone</p>
      {ios ? (
        <ol className="flex flex-col gap-1 text-text-2">
          <li className="flex items-center gap-2">1. Touchez <Share aria-label="Partager" className="h-4 w-4 text-text-1" /> <strong>Partager</strong> en bas de Safari.</li>
          <li className="flex items-center gap-2">2. Choisissez <SquarePlus aria-hidden className="h-4 w-4 text-text-1" /> <strong>Sur l&apos;écran d&apos;accueil</strong>.</li>
        </ol>
      ) : (
        <Button type="button" variant="secondary" className="self-start" onClick={async () => { await evt?.prompt(); close(); }}>
          <Download aria-hidden className="h-4 w-4" /> Ajouter à l&apos;écran d&apos;accueil
        </Button>
      )}
    </div>
  );
}
