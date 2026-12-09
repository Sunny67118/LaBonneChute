"use client";
import { useOptimistic, useTransition } from "react";
import { Heart } from "lucide-react";
import clsx from "clsx";
import { toggleFavoriteAction } from "@/app/actions/ui";

export function FavoriteButton({ lotId, initial, className }: { lotId: string; initial: boolean; className?: string }) {
  const [on, setOn] = useOptimistic(initial);
  const [, start] = useTransition();
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? "Retirer des favoris" : "Ajouter aux favoris"}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        start(async () => {
          setOn(!on);
          await toggleFavoriteAction(lotId);
        });
      }}
      className={clsx("glass grid h-10 w-10 place-items-center rounded-full border border-line/60 transition active:scale-90", className)}
    >
      <Heart className={clsx("h-[18px] w-[18px] transition-transform duration-300", on ? "scale-110 fill-danger text-danger" : "text-text-1")} aria-hidden />
    </button>
  );
}
