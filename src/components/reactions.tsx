"use client";

import clsx from "clsx";
import { Plus, SmilePlus } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { QUICK_REACTIONS, REACTION_GROUPS, type ReactionSummary } from "@/lib/reactions";

type Map = Record<string, ReactionSummary[]>;
const Ctx = createContext<{ map: Map; toggle: (messageId: string, emoji: string) => void; error: string | null } | null>(null);
const POLL_MS = 5000;

/**
 * Réactions d'un fil en (quasi) temps réel : interrogation toutes les 5 s tant que l'onglet est visible,
 * et diffusion immédiate entre onglets du même navigateur (BroadcastChannel).
 */
export function ReactionsProvider({ lotId, buyerOrgId, children }: { lotId: string; buyerOrgId: string; children: React.ReactNode }) {
  const [map, setMap] = useState<Map>({});
  const [error, setError] = useState<string | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);
  const url = `/api/messages/reactions?lot=${lotId}&buyer=${buyerOrgId}`;

  const refresh = useCallback(async () => {
    const r = await fetch(url, { cache: "no-store" }).catch(() => null);
    if (r?.ok) setMap((await r.json()).reactions ?? {});
  }, [url]);

  useEffect(() => {
    const name = `lbc-reactions-${lotId}-${buyerOrgId}`;
    channel.current = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(name);
    if (channel.current) channel.current.onmessage = (e) => setMap(e.data as Map);
    const first = setTimeout(refresh, 0);
    const t = setInterval(() => document.visibilityState === "visible" && refresh(), POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(t);
      channel.current?.close();
    };
  }, [lotId, buyerOrgId, refresh]);

  const toggle = useCallback(
    async (messageId: string, emoji: string) => {
      setError(null);
      // Mise à jour optimiste, corrigée par la réponse du serveur.
      setMap((m) => {
        const list = [...(m[messageId] ?? [])];
        const i = list.findIndex((x) => x.emoji === emoji);
        const cur = list[i];
        if (cur?.mine) {
          if (cur.count <= 1) list.splice(i, 1);
          else list[i] = { ...cur, count: cur.count - 1, mine: false, who: cur.who.filter((w) => w !== "Vous") };
        } else if (cur) list[i] = { ...cur, count: cur.count + 1, mine: true, who: [...cur.who, "Vous"] };
        else list.push({ emoji, count: 1, mine: true, who: ["Vous"] });
        return { ...m, [messageId]: list };
      });
      const r = await fetch("/api/messages/reactions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messageId, emoji }) }).catch(() => null);
      const j = r ? await r.json().catch(() => ({})) : {};
      if (!r?.ok) {
        setError(j.error ?? "Réaction non enregistrée.");
        refresh();
        return;
      }
      setMap(j.reactions);
      channel.current?.postMessage(j.reactions);
    },
    [refresh],
  );

  return (
    <Ctx.Provider value={{ map, toggle, error }}>
      {children}
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
    </Ctx.Provider>
  );
}

/** Puces de réaction d'un message + barre rapide (survol, focus ou appui long) + sélecteur complet. */
export function MessageReactions({ messageId, align = "start" }: { messageId: string; align?: "start" | "end" }) {
  const ctx = useContext(Ctx);
  const [bar, setBar] = useState(false);
  const [picker, setPicker] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const press = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!bar && !picker) return;
    const onDoc = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) {
        setBar(false);
        setPicker(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setBar(false);
        setPicker(false);
        root.current?.querySelector<HTMLElement>("[data-react-trigger]")?.focus();
      }
    };
    document.addEventListener("pointerdown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [bar, picker]);

  if (!ctx) return null;
  const list = ctx.map[messageId] ?? [];
  const pick = (emoji: string) => {
    ctx.toggle(messageId, emoji);
    setBar(false);
    setPicker(false);
  };

  return (
    <div
      ref={root}
      className={clsx("relative mt-1 flex flex-wrap items-center gap-1", align === "end" && "justify-end")}
      data-testid="reactions"
      onTouchStart={() => (press.current = setTimeout(() => setBar(true), 450))}
      onTouchEnd={() => press.current && clearTimeout(press.current)}
      onTouchMove={() => press.current && clearTimeout(press.current)}
    >
      {list.map((r) => (
        <button
          key={r.emoji}
          type="button"
          onClick={() => pick(r.emoji)}
          title={r.who.join(", ")}
          aria-pressed={r.mine}
          aria-label={`${r.emoji} ${r.count} — ${r.who.join(", ")}${r.mine ? " (cliquer pour retirer)" : ""}`}
          data-testid="reaction-chip"
          className={clsx(
            "reaction-pop inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs tabular",
            r.mine ? "border-accent bg-accent/15 font-semibold" : "border-line bg-bg-2 hover:bg-bg-3",
          )}
        >
          <span aria-hidden>{r.emoji}</span>
          <span aria-hidden>{r.count}</span>
        </button>
      ))}
      <button
        type="button"
        data-react-trigger
        onClick={() => setBar((b) => !b)}
        aria-expanded={bar}
        aria-label="Réagir au message"
        className="rounded-full p-1 text-text-3 opacity-60 hover:bg-bg-3 hover:opacity-100 focus-visible:opacity-100 group-hover:opacity-100"
      >
        <SmilePlus aria-hidden className="h-3.5 w-3.5" />
      </button>
      {bar && (
        <div role="toolbar" aria-label="Réactions rapides" className={clsx("absolute bottom-full z-20 mb-1 flex items-center gap-0.5 rounded-full border border-line bg-bg-2 p-1 shadow-lg", align === "end" ? "right-0" : "left-0")}>
          {QUICK_REACTIONS.map((e) => (
            <button key={e} type="button" onClick={() => pick(e)} aria-label={`Réagir avec ${e}`} className="rounded-full px-1.5 py-0.5 text-base hover:bg-bg-3 motion-safe:hover:scale-125 motion-safe:transition-transform">
              {e}
            </button>
          ))}
          <button type="button" onClick={() => setPicker((p) => !p)} aria-expanded={picker} aria-label="Plus de réactions" className="rounded-full p-1.5 text-text-2 hover:bg-bg-3">
            <Plus aria-hidden className="h-4 w-4" />
          </button>
        </div>
      )}
      {picker && (
        <div role="dialog" aria-label="Choisir une réaction" className={clsx("absolute top-full z-30 mt-1 w-64 rounded-xl border border-line bg-bg-2 p-2 shadow-xl", align === "end" ? "right-0" : "left-0")}>
          {REACTION_GROUPS.slice(1).map((g) => (
            <div key={g.label} className="mb-1">
              <p className="px-1 text-[11px] uppercase tracking-wider text-text-3">{g.label}</p>
              <div className="grid grid-cols-8 gap-0.5">
                {g.emojis.map((e) => (
                  <button key={e} type="button" onClick={() => pick(e)} aria-label={`Réagir avec ${e}`} className="rounded p-1 text-lg hover:bg-bg-3">
                    {e}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
