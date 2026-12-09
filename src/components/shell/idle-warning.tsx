"use client";
import { useEffect, useRef, useState } from "react";
import { Clock } from "lucide-react";
import { Button } from "../ui";
import { logoutAction } from "@/app/actions/auth";

/**
 * Inactivité (back-office) : avertissement 5 min avant l'expiration, puis déconnexion.
 * Le serveur applique de toute façon l'expiration (sessions.last_seen_at) : ceci n'est que l'interface.
 */
export function IdleWarning({ minutes, warnBefore = 5 }: { minutes: number; warnBefore?: number }) {
  const last = useRef(0);
  const lastPing = useRef(0);
  const [left, setLeft] = useState<number | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    last.current = Date.now();
    lastPing.current = Date.now();
    const ping = () => {
      lastPing.current = Date.now();
      void fetch("/api/me/ping", { cache: "no-store" });
    };
    const activity = () => {
      last.current = Date.now();
      // L'activité dans la page prolonge la session côté serveur (au plus une fois par minute).
      if (Date.now() - lastPing.current > 60_000) ping();
    };
    const events = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, activity, { passive: true }));
    const timer = setInterval(() => {
      const remaining = minutes * 60_000 - (Date.now() - last.current);
      if (remaining <= 0) {
        clearInterval(timer);
        formRef.current?.requestSubmit();
      } else setLeft(remaining <= warnBefore * 60_000 ? remaining : null);
    }, 1000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, activity));
      clearInterval(timer);
    };
  }, [minutes, warnBefore]);

  return (
    <>
      <form ref={formRef} action={logoutAction} hidden />
      {left != null && (
        <div role="alertdialog" aria-modal="true" aria-labelledby="idle-title" aria-describedby="idle-desc" className="fixed inset-0 z-[200] grid place-items-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-line bg-bg-2 p-5 elevated">
            <h2 id="idle-title" className="flex items-center gap-2 font-display text-lg font-bold"><Clock aria-hidden className="h-5 w-5 text-warning" /> Toujours là ?</h2>
            <p id="idle-desc" className="mt-2 text-sm text-text-2" aria-live="assertive">
              Par sécurité, la session d&apos;administration se ferme après {minutes} min d&apos;inactivité. Déconnexion dans{" "}
              <strong className="tabular">{Math.floor(left / 60_000)}:{String(Math.floor((left % 60_000) / 1000)).padStart(2, "0")}</strong>.
            </p>
            <div className="mt-4 flex gap-2">
              <Button
                type="button"
                autoFocus
                onClick={() => {
                  last.current = Date.now();
                  lastPing.current = Date.now();
                  void fetch("/api/me/ping", { cache: "no-store" });
                  setLeft(null);
                }}
              >
                Rester connecté
              </Button>
              <Button type="button" variant="ghost" onClick={() => formRef.current?.requestSubmit()}>Se déconnecter</Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
