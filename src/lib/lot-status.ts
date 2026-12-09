/** Machine d'états des lots et des transactions. */

export const LOT_STATUSES = [
  "brouillon",
  "publie",
  "reserve",
  "paye",
  "a_retirer",
  "livre",
  "receptionne",
  "cloture",
  "expire",
  "annule",
  "litige",
] as const;
export type LotStatus = (typeof LOT_STATUSES)[number];

export const LOT_STATUS_LABELS: Record<LotStatus, string> = {
  brouillon: "Brouillon",
  publie: "Publié",
  reserve: "Réservé",
  paye: "Payé",
  a_retirer: "À retirer",
  livre: "Livré",
  receptionne: "Réceptionné",
  cloture: "Clôturé",
  expire: "Expiré",
  annule: "Annulé",
  litige: "Litige",
};

const LOT_TRANSITIONS: Record<LotStatus, LotStatus[]> = {
  brouillon: ["publie", "annule"],
  publie: ["reserve", "paye", "expire", "annule", "brouillon"],
  reserve: ["paye", "publie", "annule"],
  paye: ["a_retirer", "livre", "receptionne", "litige", "publie"],
  a_retirer: ["receptionne", "litige", "publie"],
  livre: ["receptionne", "litige"],
  receptionne: ["cloture", "litige"],
  cloture: [],
  expire: ["publie", "annule"],
  annule: [],
  litige: ["cloture", "publie", "receptionne"],
};

export function canTransitionLot(from: LotStatus, to: LotStatus) {
  return LOT_TRANSITIONS[from]?.includes(to) ?? false;
}

export function assertLotTransition(from: LotStatus, to: LotStatus) {
  if (!canTransitionLot(from, to)) throw new TransitionError(`Transition de lot interdite : ${from} → ${to}`);
}

export const TX_STATUSES = [
  "en_attente_paiement",
  "paye",
  "a_retirer",
  "livre",
  "receptionne",
  "libere",
  "rembourse",
  "rembourse_partiel",
  "litige",
  "annule",
] as const;
export type TxStatus = (typeof TX_STATUSES)[number];

export const TX_STATUS_LABELS: Record<TxStatus, string> = {
  en_attente_paiement: "En attente de paiement",
  paye: "Payé (fonds retenus)",
  a_retirer: "À retirer",
  livre: "Livré",
  receptionne: "Réceptionné",
  libere: "Paiement libéré",
  rembourse: "Remboursé",
  rembourse_partiel: "Remboursé partiellement",
  litige: "Litige",
  annule: "Annulé",
};

const TX_TRANSITIONS: Record<TxStatus, TxStatus[]> = {
  en_attente_paiement: ["paye", "annule"],
  paye: ["a_retirer", "livre", "receptionne", "litige", "rembourse"],
  a_retirer: ["receptionne", "litige", "rembourse"],
  livre: ["receptionne", "litige", "rembourse"],
  receptionne: ["libere", "litige"],
  libere: [],
  rembourse: [],
  rembourse_partiel: [],
  litige: ["libere", "rembourse", "rembourse_partiel"],
  annule: [],
};

export function canTransitionTx(from: TxStatus, to: TxStatus) {
  return TX_TRANSITIONS[from]?.includes(to) ?? false;
}

export function assertTxTransition(from: TxStatus, to: TxStatus) {
  if (!canTransitionTx(from, to)) throw new TransitionError(`Transition de transaction interdite : ${from} → ${to}`);
}

/**
 * Règle de libération des fonds : uniquement après réception confirmée (avec poids réel),
 * ou automatiquement après le délai sans litige.
 */
export function canReleasePayment(tx: {
  status: TxStatus;
  receivedAt: Date | null;
  autoReleaseAt: Date | null;
  hasOpenDispute: boolean;
  actualWeightKg: number | null;
}, now = new Date()): { ok: boolean; reason?: string } {
  if (tx.hasOpenDispute || tx.status === "litige") return { ok: false, reason: "Litige en cours" };
  if (tx.status === "receptionne" && tx.receivedAt && tx.actualWeightKg != null) return { ok: true };
  if (["paye", "a_retirer", "livre", "receptionne"].includes(tx.status) && tx.autoReleaseAt && now >= tx.autoReleaseAt)
    return { ok: true };
  if (tx.status === "receptionne" && tx.actualWeightKg == null) return { ok: false, reason: "Poids réel manquant (la pesée fait foi)" };
  return { ok: false, reason: "Réception non confirmée et délai de libération automatique non écoulé" };
}

/** Ajoute n jours ouvrés (lun–ven) à une date. */
export function addBusinessDays(d: Date, n: number) {
  const r = new Date(d);
  let added = 0;
  while (added < n) {
    r.setDate(r.getDate() + 1);
    const day = r.getDay();
    if (day !== 0 && day !== 6) added++;
  }
  return r;
}

export class TransitionError extends Error {}
