"use client";
import { useState, useTransition } from "react";
import clsx from "clsx";
import { Monitor, Moon, Sun } from "lucide-react";
import { saveThemeAction, type ThemePref } from "@/app/actions/ui";

const OPTIONS: { v: ThemePref; label: string; Icon: typeof Sun }[] = [
  { v: "system", label: "Système", Icon: Monitor },
  { v: "dark", label: "Sombre", Icon: Moon },
  { v: "light", label: "Clair", Icon: Sun },
];

/** Sélecteur de thème : appliqué tout de suite sur la page, puis enregistré (cookie + compte). */
export function ThemePicker({ initial }: { initial: ThemePref }) {
  const [theme, setTheme] = useState<ThemePref>(initial);
  const [, start] = useTransition();
  return (
    <div role="radiogroup" aria-label="Thème" className="grid grid-cols-3 gap-1 rounded-lg border border-line p-1">
      {OPTIONS.map(({ v, label, Icon }) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={theme === v}
          onClick={() => {
            setTheme(v);
            document.documentElement.dataset.theme = v;
            start(() => void saveThemeAction(v));
          }}
          className={clsx("flex min-h-9 flex-col items-center justify-center gap-0.5 rounded-md text-[11px]", theme === v ? "bg-bg-3 font-semibold text-text-1" : "text-text-2 hover:bg-bg-3/60")}
        >
          <Icon aria-hidden className="h-4 w-4" />
          {label}
        </button>
      ))}
    </div>
  );
}
