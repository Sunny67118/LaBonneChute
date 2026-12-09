"use client";
import { useState } from "react";
import clsx from "clsx";
import { Monitor, Moon, Sun } from "lucide-react";
import { setThemeAction } from "@/app/actions/ui";

type Theme = "system" | "dark" | "light";
const OPTIONS: { v: Theme; label: string; icon: typeof Sun }[] = [
  { v: "system", label: "Système", icon: Monitor },
  { v: "dark", label: "Sombre", icon: Moon },
  { v: "light", label: "Clair", icon: Sun },
];

/**
 * Sélecteur de thème : application immédiate (attribut data-theme + cookie), avec transition de vue si
 * le navigateur la prend en charge. Le formulaire reste fonctionnel sans JavaScript (action serveur).
 */
export function ThemePicker({ current }: { current: Theme }) {
  const [theme, setTheme] = useState<Theme>(current);
  function apply(v: Theme) {
    const run = () => {
      document.documentElement.dataset.theme = v;
      document.cookie = `lbc_theme=${v}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
      setTheme(v);
    };
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    if (doc.startViewTransition && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) doc.startViewTransition(run);
    else run();
  }
  return (
    <form action={setThemeAction} className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Thème d'affichage">
      {OPTIONS.map(({ v, label, icon: Icon }) => (
        <button
          key={v}
          type="submit"
          name="theme"
          value={v}
          role="radio"
          aria-checked={theme === v}
          onClick={(e) => {
            e.preventDefault();
            apply(v);
          }}
          className={clsx(
            "flex flex-col items-center gap-2 rounded-xl border p-3 text-sm transition-colors",
            theme === v ? "border-accent bg-accent/10 text-accent" : "border-line text-text-2 hover:border-line-strong",
          )}
        >
          <span
            aria-hidden
            className={clsx(
              "grid h-12 w-full place-items-center rounded-lg border border-line",
              v === "dark" && "bg-[#0d1013]",
              v === "light" && "bg-[#f4f5f7]",
              v === "system" && "bg-[linear-gradient(90deg,#0d1013_50%,#f4f5f7_50%)]",
            )}
          >
            <Icon className={clsx("h-5 w-5", v === "light" ? "text-[#1c2126]" : v === "dark" ? "text-[#e8ecef]" : "text-accent")} />
          </span>
          {label}
        </button>
      ))}
    </form>
  );
}
