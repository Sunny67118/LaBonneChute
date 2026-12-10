"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Check, CircleHelp, Copy, History, LifeBuoy, Mic, Minus, Send, Square, SquarePen, ThumbsDown, ThumbsUp, Trash2, X } from "lucide-react";
import { Chuti, type ChutiState } from "./chuti";
import type { ChutiAsk, ChutiPublicConfig } from "./types";
import type { AgentEvent, Card, PageContext, UiEffect } from "@/server/agent/types";
import { MASK_WARNING, maskSensitive } from "@/lib/agent/guard";

/**
 * Panneau de conversation de Chuti (§ Q2, § Q8) — chargé à la demande.
 * Latéral sur grand écran (redimensionnable), feuille plein écran sur mobile ; Échap ferme ; focus piégé ;
 * réponses annoncées (aria-live poli) ; Markdown restreint rendu en éléments React (jamais de HTML brut).
 */
interface Msg {
  id: string;
  role: "user" | "assistant";
  text: string;
  cards: Card[];
  effects: UiEffect[];
  sources: { title: string; link: string }[];
  serverId?: string | null;
  notice?: string;
  rated?: 1 | -1;
  done?: boolean;
  topic?: string;
}

const SESSION_KEY = "lbc_chuti_session";
const WIDTH_KEY = "lbc_chuti_width";
const uid = () => Math.random().toString(36).slice(2);

export default function ChutiPanel({
  open,
  config,
  context,
  ask,
  onClose,
  onState,
}: {
  open: boolean;
  config: ChutiPublicConfig;
  context: PageContext;
  ask: ChutiAsk | null;
  onClose: () => void;
  onState: (s: ChutiState) => void;
}) {
  const router = useRouter();
  // Visiteurs anonymes : conversation en mémoire de SESSION uniquement (panneau rendu côté client seulement)
  const [msgs, setMsgs] = useState<Msg[]>(() => {
    if (config.loggedIn || typeof window === "undefined") return [];
    try {
      const s = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "[]") as Msg[];
      return Array.isArray(s) ? s.slice(-20) : [];
    } catch {
      return [];
    }
  });
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<ChutiState>("idle");
  const [convId, setConvId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [view, setView] = useState<"chat" | "history" | "human">("chat");
  const [width, setWidth] = useState(() => {
    if (typeof window === "undefined") return 400;
    const w = Number(localStorage.getItem(WIDTH_KEY));
    return w >= 320 && w <= 720 ? w : 400;
  });
  const [attached, setAttached] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const lastAsk = useRef<number | null>(null);

  const setBoth = useCallback(
    (s: ChutiState) => {
      setState(s);
      onState(s);
    },
    [onState],
  );

  useEffect(() => {
    if (config.loggedIn) return;
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(msgs.filter((m) => m.done !== false).slice(-20).map((m) => ({ ...m, cards: m.cards.filter((c) => c.type !== "action") }))));
    } catch {
      /* ignoré */
    }
  }, [msgs, config.loggedIn]);

  // Focus : champ de saisie à l'ouverture ; Échap ferme ; Tab reste dans le panneau
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => inputRef.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
      if (e.key === "Tab" && panelRef.current) {
        const f = panelRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])');
        if (!f.length) return;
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
    return () => {
      clearTimeout(t);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [msgs]);

  const applyEffect = useCallback((ef: UiEffect) => {
    if (ef.type === "highlight") {
      const el = document.querySelector<HTMLElement>(`[data-agent-anchor="${CSS.escape(ef.anchor)}"]`);
      if (!el) return;
      el.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
      el.classList.add("chuti-highlight");
      setTimeout(() => el.classList.remove("chuti-highlight"), 3500);
    }
  }, []);

  const send = useCallback(
    async (text: string, extra?: { topic?: string; step?: string }) => {
      if (!text.trim() || busy) return;
      // Masquage dès le navigateur : la donnée sensible n'est ni affichée, ni envoyée, ni conservée (le serveur masque aussi).
      const { text: q, masked } = maskSensitive(text.trim());
      const kinds = [...new Set(masked)];
      const localNotice = kinds.length ? `Par sécurité, j'ai masqué ${kinds.map((k) => MASK_WARNING[k]).join(" et ")} avant l'envoi. Ne saisissez jamais ce type de données ici.` : undefined;
      const user: Msg = { id: uid(), role: "user", text: q, cards: [], effects: [], sources: [], topic: extra?.topic, done: true };
      const bot: Msg = { id: uid(), role: "assistant", text: "", cards: [], effects: [], sources: [], done: false, notice: localNotice };
      const historyForAnon = config.loggedIn ? undefined : msgs.filter((m) => m.done !== false && m.text).slice(-8).map((m) => ({ role: m.role, text: m.text.slice(0, 1500) }));
      setMsgs((m) => [...m, user, bot]);
      setInput("");
      setAttached(null);
      setBusy(true);
      setNotice(null);
      setBoth("thinking");
      const ac = new AbortController();
      abortRef.current = ac;
      const update = (fn: (m: Msg) => Msg) => setMsgs((all) => all.map((m) => (m.id === bot.id ? fn(m) : m)));
      try {
        const res = await fetch("/api/agent/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: q, conversationId: convId, page: { ...context, topic: extra?.topic ?? null, step: extra?.step ?? context.step ?? null }, history: historyForAnon }),
          signal: ac.signal,
        });
        if (!res.ok || !res.body) throw new Error(res.status === 400 ? "Message invalide." : "Service indisponible.");
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let buf = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += value;
          let i: number;
          while ((i = buf.indexOf("\n\n")) >= 0) {
            const chunk = buf.slice(0, i);
            buf = buf.slice(i + 2);
            if (!chunk.startsWith("data: ")) continue;
            const e = JSON.parse(chunk.slice(6)) as AgentEvent;
            switch (e.type) {
              case "meta":
                if (e.conversationId) setConvId(e.conversationId);
                if (e.notice) setNotice(e.notice);
                break;
              case "notice":
                update((m) => ({ ...m, notice: e.text }));
                break;
              case "state":
                setBoth(e.state);
                break;
              case "text":
                update((m) => ({ ...m, text: m.text + e.delta }));
                break;
              case "reset":
                update((m) => ({ ...m, text: "" }));
                break;
              case "card":
                update((m) => ({ ...m, cards: [...m.cards, e.card] }));
                break;
              case "effect":
                update((m) => ({ ...m, effects: [...m.effects, e.effect] }));
                applyEffect(e.effect);
                break;
              case "sources":
                update((m) => ({ ...m, sources: e.items }));
                break;
              case "error":
                update((m) => ({ ...m, text: m.text || e.message }));
                break;
              case "done":
                update((m) => ({ ...m, serverId: e.messageId, done: true }));
                break;
            }
          }
        }
      } catch (err) {
        if ((err as Error).name === "AbortError") update((m) => ({ ...m, text: m.text ? `${m.text} …` : "Réponse interrompue.", done: true }));
        else {
          update((m) => ({ ...m, text: "Je suis indisponible pour le moment. L'aide du site reste accessible.", done: true }));
          setBoth("offline");
        }
      } finally {
        update((m) => ({ ...m, done: true }));
        setBusy(false);
        abortRef.current = null;
        setTimeout(() => setState((s) => (s === "answering" || s === "thinking" ? "idle" : s)), 1500);
      }
    },
    [busy, config.loggedIn, msgs, convId, context, setBoth, applyEffect],
  );

  // Question venant d'un bouton « Demander à Chuti » : pré-remplie, contexte joint visible
  useEffect(() => {
    if (!ask || !open || ask.nonce === lastAsk.current) return;
    lastAsk.current = ask.nonce ?? null;
    setView("chat");
    setInput(ask.question);
    setAttached(ask.topic ?? null);
    setTimeout(() => inputRef.current?.focus(), 50);
  }, [ask, open]);

  const newConversation = () => {
    abortRef.current?.abort();
    setMsgs([]);
    setConvId(null);
    setNotice(null);
    setView("chat");
    setBoth("idle");
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      /* ignoré */
    }
  };

  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = width;
    const move = (ev: PointerEvent) => setWidth(Math.min(720, Math.max(320, startW + (startX - ev.clientX))));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      try {
        localStorage.setItem(WIDTH_KEY, String(width));
      } catch {
        /* ignoré */
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  if (!open) return null;
  const empty = msgs.length === 0;

  return (
    <div
      ref={panelRef}
      data-chuti-panel
      role="dialog"
      aria-modal="false"
      aria-labelledby="chuti-title"
      className="chuti-panel fixed inset-0 z-[95] flex flex-col bg-bg-1 lg:inset-y-0 lg:left-auto lg:right-0 lg:w-[var(--chuti-w)] lg:border-l lg:border-line lg:shadow-2xl"
      style={{ ["--chuti-w" as string]: `${width}px` }}
    >
      <div aria-hidden className="absolute inset-y-0 left-0 hidden w-1.5 cursor-ew-resize hover:bg-accent/30 lg:block" onPointerDown={startResize} />
      <header className="flex items-center gap-3 border-b border-line px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <Chuti variant="avatar" size={40} state={state} decorative />
        <div className="min-w-0 flex-1">
          <h2 id="chuti-title" className="font-display text-base font-semibold leading-tight">{config.name}</h2>
          <p className="text-xs text-text-2">Assistant IA{config.simplified ? " · mode simplifié" : ""}</p>
        </div>
        <IconBtn label="Nouvelle conversation" onClick={newConversation}><SquarePen size={18} /></IconBtn>
        {config.loggedIn && <IconBtn label="Historique" onClick={() => setView(view === "history" ? "chat" : "history")} pressed={view === "history"}><History size={18} /></IconBtn>}
        <Link href="/aide/chuti" className="grid h-9 w-9 place-items-center rounded-lg text-text-2 hover:bg-bg-3 hover:text-text-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent" aria-label="Aide sur l'assistant" title="Aide sur l'assistant">
          <CircleHelp size={18} aria-hidden />
        </Link>
        <IconBtn label="Réduire" onClick={onClose} className="hidden lg:grid"><Minus size={18} /></IconBtn>
        <IconBtn label="Fermer" onClick={onClose}><X size={18} /></IconBtn>
      </header>

      <p className="border-b border-line bg-bg-2 px-3 py-1.5 text-xs text-text-2">
        {config.name} utilise un service d&apos;IA externe. N&apos;y saisissez ni mot de passe, ni données bancaires.
      </p>

      {view === "history" ? (
        <HistoryView
          onOpen={async (id) => {
            const r = await fetch(`/api/agent/conversations/${id}`, { cache: "no-store" });
            if (!r.ok) return;
            const j = (await r.json()) as { messages: { id: string; role: "user" | "assistant"; content: string; cards: Card[] }[] };
            setMsgs(j.messages.map((m) => ({ id: m.id, role: m.role, text: m.content, cards: (m.cards ?? []).filter((c) => c.type !== "action"), effects: [], sources: [], serverId: m.id, done: true })));
            setConvId(id);
            setView("chat");
          }}
          onDeletedCurrent={(id) => id === convId && newConversation()}
        />
      ) : view === "human" ? (
        <HumanForm
          loggedIn={config.loggedIn}
          defaultSummary={[...msgs].reverse().find((m) => m.role === "user")?.text ?? ""}
          context={context}
          conversationId={convId}
          onDone={() => setView("chat")}
        />
      ) : (
        <div ref={listRef} className="flex-1 space-y-4 overflow-y-auto px-3 py-4" aria-live="polite" aria-relevant="additions text" aria-busy={busy}>
          {empty && (
            <div className="flex flex-col items-center gap-3 pt-2 text-center">
              <Chuti variant="full" size={120} state={state === "idle" ? "idle" : state} decorative />
              <p className="max-w-80 text-[15px]">{config.welcome}</p>
            </div>
          )}
          {notice && <p className="rounded-lg border border-line bg-bg-2 px-3 py-2 text-xs text-text-2" role="status">{notice}</p>}
          {msgs.map((m) => (
            <MessageView key={m.id} m={m} name={config.name} loggedIn={config.loggedIn} onNavigate={(p) => router.push(p)} onAsk={(q) => send(q)} />
          ))}
          {(empty || (!busy && msgs.length < 3)) && (
            <div className="flex flex-wrap gap-2" aria-label="Questions suggérées">
              {config.suggestions.map((s) => (
                <button key={s} type="button" onClick={() => send(s)} className="rounded-full border border-line bg-bg-2 px-3 py-1.5 text-sm hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {view === "chat" && (
        <form
          className="border-t border-line p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
          onSubmit={(e) => {
            e.preventDefault();
            void send(input, attached ? { topic: attached } : undefined);
          }}
        >
          {attached && (
            <p className="mb-1.5 flex items-center gap-2 text-xs text-text-2">
              <span className="rounded-full bg-bg-3 px-2 py-0.5">Contexte joint : {attached}</span>
              <button type="button" className="underline" onClick={() => setAttached(null)}>Retirer</button>
            </p>
          )}
          <div className="flex items-end gap-2">
            <label htmlFor="chuti-input" className="sr-only">Votre question pour {config.name}</label>
            <textarea
              id="chuti-input"
              ref={inputRef}
              rows={1}
              maxLength={1200}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                if (!busy) setBoth(e.target.value ? "listening" : "idle");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send(input, attached ? { topic: attached } : undefined);
                }
              }}
              placeholder="Posez votre question…"
              className="max-h-40 min-h-11 flex-1 resize-none rounded-xl border border-line bg-bg-2 px-3 py-2.5 text-base outline-none focus:border-accent"
            />
            {config.voice && <VoiceButton onText={(t) => setInput((v) => (v ? `${v} ${t}` : t))} />}
            {busy ? (
              <IconBtn label="Arrêter la réponse" onClick={() => abortRef.current?.abort()} className="h-11 w-11 border border-line"><Square size={16} /></IconBtn>
            ) : (
              <button type="submit" disabled={!input.trim()} aria-label="Envoyer" className="grid h-11 w-11 place-items-center rounded-xl bg-accent text-on-accent disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2">
                <Send size={18} aria-hidden />
              </button>
            )}
          </div>
          <div className="mt-1.5 flex justify-between text-xs text-text-3">
            <button type="button" onClick={() => setView("human")} className="inline-flex items-center gap-1 underline-offset-2 hover:text-text-1 hover:underline">
              <LifeBuoy size={14} aria-hidden /> Parler à un humain
            </button>
            <span>Réponses indicatives, vérifiez avant d&apos;agir.</span>
          </div>
        </form>
      )}
    </div>
  );
}

function IconBtn({ label, onClick, children, className, pressed }: { label: string; onClick: () => void; children: ReactNode; className?: string; pressed?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} aria-pressed={pressed} className={`grid h-9 w-9 place-items-center rounded-lg text-text-2 hover:bg-bg-3 hover:text-text-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${className ?? ""}`}>
      <span aria-hidden className="contents">{children}</span>
    </button>
  );
}

// --- Rendu Markdown restreint : gras, listes, liens INTERNES uniquement --------------------------------------

function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\((\/[^)\s]*)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1]) out.push(<strong key={`${key}-b${i++}`}>{m[1]}</strong>);
    else if (m[2] && m[3] && m[3].startsWith("/") && !m[3].startsWith("//"))
      out.push(
        <Link key={`${key}-l${i++}`} href={m[3]} className="font-medium text-accent underline underline-offset-2">
          {m[2]}
        </Link>,
      );
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function RestrictedMarkdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (!list) return;
    const L = list.ordered ? "ol" : "ul";
    blocks.push(
      <L key={`l${blocks.length}`} className={`${list.ordered ? "list-decimal" : "list-disc"} space-y-0.5 pl-5`}>
        {list.items.map((it, j) => <li key={j}>{inline(it, `li${blocks.length}-${j}`)}</li>)}
      </L>,
    );
    list = null;
  };
  text.split("\n").forEach((line, idx) => {
    const ul = /^\s*[-*•]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (ul || ol) {
      const ordered = !!ol;
      if (list && list.ordered !== ordered) flush();
      list ??= { ordered, items: [] };
      list.items.push((ul ?? ol)![1]!);
      return;
    }
    flush();
    if (line.trim()) blocks.push(<p key={`p${idx}`}>{inline(line.replace(/^#+\s*/, ""), `p${idx}`)}</p>);
  });
  flush();
  return <div className="space-y-2">{blocks}</div>;
}

function MessageView({ m, name, loggedIn, onNavigate, onAsk }: { m: Msg; name: string; loggedIn: boolean; onNavigate: (p: string) => void; onAsk: (q: string) => void }) {
  const [rated, setRated] = useState<1 | -1 | undefined>(m.rated);
  const [comment, setComment] = useState("");
  const [askComment, setAskComment] = useState(false);
  const [copied, setCopied] = useState(false);
  if (m.role === "user")
    return (
      <div className="flex flex-col items-end gap-1">
        {m.topic && <span className="text-[11px] text-text-3">Contexte joint : {m.topic}</span>}
        <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-accent px-3 py-2 text-[15px] text-on-accent">{m.text}</p>
      </div>
    );
  const rate = async (r: 1 | -1, c?: string) => {
    setRated(r);
    await fetch("/api/agent/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messageId: m.serverId ?? null, rating: r, comment: c || undefined }) }).catch(() => undefined);
  };
  return (
    <div className="flex gap-2">
      <Chuti variant="avatar" size={32} decorative className="mt-0.5" />
      <div className="min-w-0 flex-1 space-y-2">
        <span className="sr-only">{name} :</span>
        {m.notice && <p className="rounded-lg border border-warning/40 bg-warning/10 px-2 py-1 text-xs">{m.notice}</p>}
        {m.text ? (
          <div className="rounded-2xl rounded-tl-md bg-bg-2 px-3 py-2 text-[15px] leading-relaxed">
            <RestrictedMarkdown text={m.text} />
          </div>
        ) : (
          !m.done && <p className="text-sm text-text-2" role="status">{name} réfléchit…</p>
        )}
        {m.cards.map((c, i) => <CardView key={i} c={c} loggedIn={loggedIn} />)}
        {m.effects.filter((e) => e.type === "navigate").length > 0 && (
          <div className="flex flex-wrap gap-2">
            {m.effects
              .filter((e): e is Extract<UiEffect, { type: "navigate" }> => e.type === "navigate")
              .map((e) => (
                <button key={e.path} type="button" onClick={() => onNavigate(e.path)} className="rounded-full bg-accent/10 px-3 py-1.5 text-sm font-medium text-accent hover:bg-accent/20">
                  {e.label}
                </button>
              ))}
          </div>
        )}
        {m.sources.length > 0 && (
          <p className="text-xs text-text-2">
            Pour en savoir plus :{" "}
            {m.sources.map((s, i) => (
              <Fragment key={s.link}>
                {i > 0 && " · "}
                <Link href={s.link} className="underline underline-offset-2">{s.title}</Link>
              </Fragment>
            ))}
          </p>
        )}
        {m.done && m.text && (
          <div className="flex items-center gap-1 text-text-3">
            <SmallBtn label="Réponse utile" pressed={rated === 1} onClick={() => rate(1)}><ThumbsUp size={14} /></SmallBtn>
            <SmallBtn label="Réponse pas utile" pressed={rated === -1} onClick={() => { setAskComment(true); void rate(-1); }}><ThumbsDown size={14} /></SmallBtn>
            <SmallBtn
              label={copied ? "Copié" : "Copier"}
              onClick={() => {
                void navigator.clipboard?.writeText(m.text).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                });
              }}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
            </SmallBtn>
            {/voulez-vous le d[ée]tail/i.test(m.text) && (
              <button type="button" className="ml-1 rounded-full border border-line px-2 py-0.5 text-xs hover:border-line-strong" onClick={() => onAsk("Oui, le détail s'il vous plaît.")}>
                Oui, le détail
              </button>
            )}
          </div>
        )}
        {askComment && (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void rate(-1, comment);
              setAskComment(false);
            }}
          >
            <label className="sr-only" htmlFor={`fb-${m.id}`}>Qu&apos;est-ce qui n&apos;allait pas ?</label>
            <input id={`fb-${m.id}`} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} placeholder="Qu'est-ce qui n'allait pas ? (facultatif)" className="min-h-9 flex-1 rounded-lg border border-line bg-bg-2 px-2 text-sm" />
            <button type="submit" className="rounded-lg border border-line px-2 text-sm">Envoyer</button>
          </form>
        )}
      </div>
    </div>
  );
}

function SmallBtn({ label, onClick, children, pressed }: { label: string; onClick: () => void; children: ReactNode; pressed?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={pressed} onClick={onClick} className={`grid h-7 w-7 place-items-center rounded-md hover:bg-bg-3 hover:text-text-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${pressed ? "text-accent" : ""}`}>
      <span aria-hidden className="contents">{children}</span>
    </button>
  );
}

function CardView({ c, loggedIn }: { c: Card; loggedIn: boolean }) {
  switch (c.type) {
    case "lot":
      return (
        <Link href={c.link} className="block rounded-xl border border-line bg-bg-2 p-3 hover:border-line-strong">
          <p className="text-xs text-text-3">{c.reference}</p>
          <p className="font-medium">{c.title}</p>
          <p className="text-sm text-text-2">{c.status}</p>
        </Link>
      );
    case "simulation":
      return (
        <div className="rounded-xl border border-line bg-bg-2 p-3 text-sm">
          <p className="font-semibold">{c.title}</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {c.before && (
              <div>
                <p className="text-xs text-text-3">{c.before.label}</p>
                <p className="font-display text-lg font-semibold">{c.before.value}</p>
              </div>
            )}
            {c.after && (
              <div>
                <p className="text-xs text-text-3">{c.after.label}</p>
                <p className="font-display text-lg font-semibold text-success">{c.after.value}</p>
              </div>
            )}
          </div>
          {c.delta && <p className="mt-1">Gain estimé : <strong>{c.delta}</strong></p>}
          <p className="mt-2 text-xs text-text-2">Estimation indicative. Hypothèses : {c.hypotheses.join(" ; ")}.</p>
        </div>
      );
    case "plan":
      return (
        <div className="rounded-xl border border-line bg-bg-2 p-3 text-sm">
          <p className="font-semibold">Formule {c.label}</p>
          <ul className="mt-1 list-disc pl-5 text-text-2">{c.features.map((f) => <li key={f}>{f}</li>)}</ul>
        </div>
      );
    case "plans":
      return (
        <div className="grid gap-2 rounded-xl border border-line bg-bg-2 p-3 text-sm">
          {c.plans.map((p) => (
            <div key={p.label} className="flex justify-between gap-2">
              <span className="font-medium">{p.label}</span>
              <span>{p.monthly}/mois · commission {p.commission}</span>
            </div>
          ))}
          <p className="text-xs text-text-2">Acheteurs : frais de service {c.buyerFee}. Grille indicative.</p>
        </div>
      );
    case "passages":
      return (
        <div className="space-y-2">
          {c.items.map((it) => (
            <div key={it.title} className="rounded-xl border border-line bg-bg-2 p-3 text-sm">
              <p className="font-medium">{it.title}</p>
              <p className="mt-1 line-clamp-4 text-text-2">{it.text}</p>
              {it.link && <Link href={it.link} className="mt-1 inline-block text-xs underline">Ouvrir la page</Link>}
            </div>
          ))}
        </div>
      );
    case "action":
      return loggedIn ? <ActionCard c={c} /> : null;
  }
}

/** Carte « action proposée » : SEUL ce clic déclenche l'exécution (jeton à usage unique, revérifié). */
function ActionCard({ c }: { c: Extract<Card, { type: "action" }> }) {
  const [status, setStatus] = useState<"idle" | "busy" | "done" | "cancelled" | "error">("idle");
  const [msg, setMsg] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const decide = async (decision: "confirm" | "cancel") => {
    setStatus("busy");
    const r = await fetch("/api/agent/actions/confirm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: c.id, token: c.token, paramsHash: c.paramsHash, decision }) }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { status?: string; message?: string; error?: string; link?: string } | null;
    if (r?.ok) {
      setStatus(j?.status === "cancelled" ? "cancelled" : "done");
      setMsg(j?.message ?? null);
      setLink(j?.link ?? null);
    } else {
      setStatus("error");
      setMsg(j?.error ?? "L'action n'a pas pu être réalisée.");
    }
  };
  return (
    <div className="rounded-xl border-2 border-accent/40 bg-bg-2 p-3 text-sm" role="group" aria-label="Action proposée par l'assistant">
      <p className="text-xs font-semibold uppercase tracking-wide text-text-3">Action proposée — à confirmer</p>
      <p className="mt-1 font-medium">{c.summary}</p>
      {status === "idle" || status === "busy" ? (
        <div className="mt-2 flex gap-2">
          <button type="button" disabled={status === "busy" || !c.token} onClick={() => decide("confirm")} className="rounded-lg bg-accent px-3 py-1.5 font-medium text-on-accent disabled:opacity-50">
            Confirmer
          </button>
          <button type="button" disabled={status === "busy" || !c.token} onClick={() => decide("cancel")} className="rounded-lg border border-line px-3 py-1.5">
            Annuler
          </button>
        </div>
      ) : (
        <p className={`mt-2 ${status === "error" ? "text-danger" : "text-text-2"}`} role="status">
          {msg}
          {link && (
            <>
              {" "}
              <Link href={link} className="underline">Ouvrir</Link>
            </>
          )}
        </p>
      )}
    </div>
  );
}

function HistoryView({ onOpen, onDeletedCurrent }: { onOpen: (id: string) => void; onDeletedCurrent: (id: string) => void }) {
  const [items, setItems] = useState<{ id: string; title: string | null; updated_at: string }[] | null>(null);
  const load = useCallback(() => {
    fetch("/api/agent/conversations", { cache: "no-store" })
      .then((r) => r.json())
      .then((j: { conversations: { id: string; title: string | null; updated_at: string }[] }) => setItems(j.conversations))
      .catch(() => setItems([]));
  }, []);
  useEffect(load, [load]);
  return (
    <div className="flex-1 overflow-y-auto p-3">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="font-semibold">Historique</h3>
        {items && items.length > 0 && (
          <button
            type="button"
            className="text-xs text-danger underline"
            onClick={async () => {
              if (!confirm("Supprimer toutes vos conversations avec l'assistant ?")) return;
              await fetch("/api/agent/conversations", { method: "DELETE" });
              items.forEach((i) => onDeletedCurrent(i.id));
              load();
            }}
          >
            Tout supprimer
          </button>
        )}
      </div>
      {!items ? (
        <p className="text-sm text-text-2">Chargement…</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-text-2">Aucune conversation enregistrée.</p>
      ) : (
        <ul className="space-y-1">
          {items.map((c) => (
            <li key={c.id} className="flex items-center gap-2 rounded-lg hover:bg-bg-2">
              <button type="button" className="min-w-0 flex-1 truncate px-2 py-2 text-left text-sm" onClick={() => onOpen(c.id)}>
                {c.title || "Conversation"} <span className="text-xs text-text-3">· {new Date(c.updated_at).toLocaleDateString("fr-FR")}</span>
              </button>
              <button
                type="button"
                aria-label="Supprimer cette conversation"
                className="grid h-8 w-8 place-items-center rounded-md text-text-3 hover:text-danger"
                onClick={async () => {
                  await fetch(`/api/agent/conversations/${c.id}`, { method: "DELETE" });
                  onDeletedCurrent(c.id);
                  load();
                }}
              >
                <Trash2 size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function HumanForm({ loggedIn, defaultSummary, context, conversationId, onDone }: { loggedIn: boolean; defaultSummary: string; context: PageContext; conversationId: string | null; onDone: () => void }) {
  const [summary, setSummary] = useState(defaultSummary);
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "sent" | "error">("idle");
  const [err, setErr] = useState<string | null>(null);
  if (state === "sent")
    return (
      <div className="flex-1 space-y-3 p-4 text-center">
        <Chuti variant="full" size={100} state="happy" decorative />
        <p>Message envoyé à l&apos;équipe. Elle vous répondra par e-mail.</p>
        <button type="button" onClick={onDone} className="rounded-lg border border-line px-3 py-1.5">Revenir à la conversation</button>
      </div>
    );
  return (
    <form
      className="flex-1 space-y-3 overflow-y-auto p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setState("busy");
        const r = await fetch("/api/agent/support", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ summary, email: loggedIn ? undefined : email, page: { path: context.path, mode: context.mode }, conversationId, consent }) }).catch(() => null);
        if (r?.ok) setState("sent");
        else {
          setState("error");
          setErr(((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? "Envoi impossible.");
        }
      }}
    >
      <h3 className="font-semibold">Parler à un humain</h3>
      <p className="text-sm text-text-2">Votre message part à l&apos;équipe La Bonne Chute avec la page où vous êtes{conversationId ? " et l'accès à cette conversation" : ""}.</p>
      <label className="block text-sm font-medium" htmlFor="chuti-human-msg">Votre message</label>
      <textarea id="chuti-human-msg" required minLength={5} maxLength={2000} rows={5} value={summary} onChange={(e) => setSummary(e.target.value)} className="w-full rounded-xl border border-line bg-bg-2 p-2 text-base" />
      {!loggedIn && (
        <>
          <label className="block text-sm font-medium" htmlFor="chuti-human-email">Votre e-mail (pour vous répondre)</label>
          <input id="chuti-human-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-xl border border-line bg-bg-2 p-2 text-base" />
        </>
      )}
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" required checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1" />
        J&apos;accepte que ce message et son contexte soient transmis à l&apos;équipe.
      </label>
      {err && <p className="text-sm text-danger" role="alert">{err}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={state === "busy"} className="rounded-lg bg-accent px-3 py-1.5 font-medium text-on-accent disabled:opacity-50">Envoyer</button>
        <button type="button" onClick={onDone} className="rounded-lg border border-line px-3 py-1.5">Annuler</button>
      </div>
    </form>
  );
}

/** Dictée vocale (drapeau désactivé par défaut) : API du navigateur, aucune donnée envoyée par nous. */
function VoiceButton({ onText }: { onText: (t: string) => void }) {
  const [on, setOn] = useState(false);
  const recRef = useRef<{ stop: () => void } | null>(null);
  type Rec = { lang: string; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; start: () => void; stop: () => void };
  const Ctor = typeof window !== "undefined" ? ((window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => Rec }).webkitSpeechRecognition) : undefined;
  if (!Ctor) return null;
  return (
    <button
      type="button"
      aria-label={on ? "Arrêter la dictée" : "Dicter"}
      aria-pressed={on}
      onClick={() => {
        if (on) {
          recRef.current?.stop();
          return;
        }
        const r = new Ctor();
        r.lang = "fr-FR";
        r.interimResults = false;
        r.onresult = (e) => onText(Array.from(e.results).map((x) => x[0]?.transcript ?? "").join(" "));
        r.onend = () => setOn(false);
        recRef.current = r;
        setOn(true);
        r.start();
      }}
      className={`grid h-11 w-11 place-items-center rounded-xl border border-line ${on ? "bg-danger/10 text-danger" : "text-text-2"}`}
    >
      <Mic size={18} aria-hidden />
    </button>
  );
}
