/** Étapes de la timeline d'une transaction (Payé → À retirer / Livré → Réceptionné → Clôturé). */
const ORDER = ["en_attente_paiement", "paye", "a_retirer", "livre", "receptionne", "libere"] as const;

export function txSteps(status: string, logistics: string) {
  const steps = ["Paiement", logistics === "livraison" ? "Livraison" : "Enlèvement", "Réception", "Paiement libéré"];
  let current: number;
  switch (status) {
    case "en_attente_paiement":
      current = 0;
      break;
    case "paye":
    case "a_retirer":
    case "livre":
    case "litige":
      current = status === "livre" ? 2 : 1;
      break;
    case "receptionne":
      current = 3;
      break;
    case "libere":
    case "rembourse_partiel":
      current = 4;
      break;
    default:
      current = ORDER.indexOf(status as (typeof ORDER)[number]);
  }
  return { steps, current: Math.max(0, current) };
}

export const buyerSteps = txSteps;
export const sellerSteps = txSteps;
