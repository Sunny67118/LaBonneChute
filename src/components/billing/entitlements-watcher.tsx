"use client";
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/**
 * Mise à jour des droits sans rechargement :
 * - l'onglet qui change de formule prévient les autres (BroadcastChannel) ;
 * - chaque onglet vérifie aussi la version au retour au premier plan et toutes les 30 s
 *   (changement venant de Stripe, de l'admin ou d'un autre appareil).
 * Si la version a changé : router.refresh() (données serveur relues, état client conservé).
 */
export function EntitlementsWatcher({ version }: { version: number }) {
  const router = useRouter();
  const current = useRef(version);

  useEffect(() => {
    const prev = current.current;
    current.current = version;
    if (version !== prev && "BroadcastChannel" in window) {
      const bc = new BroadcastChannel("lbc-entitlements");
      bc.postMessage({ version });
      bc.close();
    }
  }, [version]);

  useEffect(() => {
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch("/api/me/entitlements", { cache: "no-store" });
        if (!r.ok) return;
        const { version: v } = (await r.json()) as { version: number };
        if (v !== current.current) {
          current.current = v;
          router.refresh();
        }
      } catch {
        /* hors ligne : on réessaiera */
      }
    };
    const bc = "BroadcastChannel" in window ? new BroadcastChannel("lbc-entitlements") : null;
    if (bc) bc.onmessage = (e: MessageEvent<{ version: number }>) => {
      if (e.data?.version !== current.current) {
        current.current = e.data.version;
        router.refresh();
      }
    };
    const t = window.setInterval(check, 30_000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      bc?.close();
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [router]);

  return null;
}
