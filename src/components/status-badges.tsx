import { Badge } from "./ui";
import { LOT_STATUS_LABELS, TX_STATUS_LABELS, type LotStatus, type TxStatus } from "@/lib/lot-status";

const lotTone: Record<LotStatus, "neutral" | "green" | "orange" | "red" | "steel"> = {
  brouillon: "neutral",
  publie: "green",
  reserve: "orange",
  paye: "orange",
  a_retirer: "orange",
  livre: "orange",
  receptionne: "green",
  cloture: "steel",
  expire: "neutral",
  annule: "neutral",
  litige: "red",
};

export function LotStatusBadge({ status }: { status: LotStatus }) {
  return <Badge tone={lotTone[status]}>{LOT_STATUS_LABELS[status]}</Badge>;
}

export function TxStatusBadge({ status }: { status: TxStatus }) {
  const tone = status === "libere" ? "green" : status === "litige" ? "red" : status.startsWith("rembourse") || status === "annule" ? "neutral" : "orange";
  return <Badge tone={tone}>{TX_STATUS_LABELS[status]}</Badge>;
}

export function MaterialSwatch({ material }: { material: string }) {
  return <span aria-hidden className="inline-block h-3 w-3 rounded-sm ring-1 ring-black/20" style={{ background: `var(--mat-${material}, var(--mat-autre))` }} />;
}
