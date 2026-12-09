"use client";
import { useFormStatus } from "react-dom";
import { Loader2, Lock } from "lucide-react";
import { Button } from "./ui";

/** Bouton de paiement : état « en cours » pendant l'envoi (jamais bloquant au-delà de la requête). */
export function PayButton({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="w-full" disabled={pending} aria-busy={pending}>
      {pending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Lock aria-hidden className="h-4 w-4" />}
      {children}
    </Button>
  );
}
