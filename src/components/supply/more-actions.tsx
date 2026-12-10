import { MoreHorizontal } from "lucide-react";

/** Actions secondaires repliées (N3 : un seul bouton principal visible). */
export function MoreActions({ children }: { children: React.ReactNode }) {
  return (
    <details className="relative">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm font-medium hover:bg-bg-3 [&::-webkit-details-marker]:hidden">
        <MoreHorizontal aria-hidden className="h-4 w-4" /> Plus d&apos;actions
      </summary>
      <div className="absolute right-0 z-30 mt-2 flex w-56 flex-col gap-1 rounded-xl border border-line bg-bg-2 p-2 shadow-lg [&_button]:w-full [&_button]:justify-start [&_a]:block [&_a]:rounded-lg [&_a]:px-3 [&_a]:py-2 [&_a]:text-sm hover:[&_a]:bg-bg-3">
        {children}
      </div>
    </details>
  );
}
