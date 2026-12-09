import { HandCoins, ShoppingBag } from "lucide-react";
import { Button, Card } from "@/components/ui";
import { activateSideAction } from "@/app/actions/ui";

/** Côté du marché non activé : explication courte + activation en un clic (jamais un sélecteur désactivé). */
export function SideLocked({ side }: { side: "sell" | "buy" }) {
  const sell = side === "sell";
  const Icon = sell ? HandCoins : ShoppingBag;
  return (
    <Card className="blueprint mx-auto mt-8 flex max-w-xl flex-col items-center gap-4 py-12 text-center">
      <span className="grid h-14 w-14 place-items-center rounded-2xl bg-accent/12 text-accent">
        <Icon className="h-7 w-7" aria-hidden />
      </span>
      <h1 className="font-display text-2xl font-bold">{sell ? "Vendez aussi vos chutes" : "Achetez aussi de la matière"}</h1>
      <p className="max-w-md text-text-2">
        {sell
          ? "Une même usine vend une matière et en achète une autre. Activez la vente : vos chutes partent chez un voisin, plus cher qu'au recycleur. Le compte de paiement ne sera demandé qu'au moment d'être payé."
          : "Activez l'achat pour trouver de la matière à moins de 50 km, moins chère que le neuf. Seuls 6 % de frais de service s'appliquent."}
      </p>
      <form action={activateSideAction}>
        <input type="hidden" name="side" value={side} />
        <Button>{sell ? "Activer la vente" : "Activer l'achat"}</Button>
      </form>
    </Card>
  );
}
