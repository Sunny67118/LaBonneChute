"use client";

import Link from "next/link";
import { X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { PublicProfile } from "@/server/profiles";
import { ProfileView } from "./profile-view";

/**
 * Nom d'organisation cliquable : ouvre un tiroir latéral avec le profil public
 * (piège de focus, Échap pour fermer, retour du focus au déclencheur).
 */
export function ProfileLink({ orgId, name, className }: { orgId: string; name: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    trigger.current?.focus();
  }, []);

  const show = () => {
    setOpen(true);
    if (profile) return;
    setError(null);
    fetch(`/api/organisations/${orgId}`)
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error ?? "Profil indisponible.");
        setProfile(j.profile);
      })
      .catch((e: Error) => setError(e.message));
  };

  useEffect(() => {
    if (!open) return;
    const el = panel.current;
    el?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      } else if (e.key === "Tab" && el) {
        const f = [...el.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')];
        if (f.length === 0) return;
        const first = f[0]!;
        const last = f[f.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [open, close]);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        onClick={show}
        className={className ?? "font-semibold underline decoration-dotted underline-offset-2 hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"}
        aria-haspopup="dialog"
        data-testid="profile-link"
      >
        {name}
      </button>
      {open &&
        createPortal(
          <div className="fixed inset-0 z-50 flex justify-end" data-testid="profile-drawer">
            <div className="absolute inset-0 bg-black/50 motion-safe:animate-[fade-in_.15s_ease-out]" onClick={close} aria-hidden />
            <div
              ref={panel}
              role="dialog"
              aria-modal="true"
              aria-labelledby={`profile-title-${orgId}`}
              className="relative flex h-full w-full max-w-md flex-col gap-4 overflow-y-auto border-l border-line bg-bg-2 p-5 shadow-2xl motion-safe:animate-[slide-in_.2s_ease-out]"
            >
              <div className="flex items-start justify-between gap-3">
                <h2 id={`profile-title-${orgId}`} className="font-display text-xl font-bold">{name}</h2>
                <button type="button" onClick={close} aria-label="Fermer le profil" data-autofocus className="rounded-lg p-1.5 text-text-2 hover:bg-bg-3">
                  <X aria-hidden className="h-5 w-5" />
                </button>
              </div>
              {error ? (
                <p role="alert" className="text-sm text-danger">{error}</p>
              ) : profile ? (
                <ProfileView p={profile} />
              ) : (
                <div className="flex flex-col gap-2" aria-busy="true" aria-label="Chargement du profil">
                  <div className="skeleton h-14 w-full" />
                  <div className="skeleton h-20 w-full" />
                </div>
              )}
              <Link href={`/organisations/${orgId}`} className="mt-auto inline-flex justify-center rounded-xl border border-line px-4 py-2 text-sm font-semibold hover:bg-bg-3">
                Voir la page complète
              </Link>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
