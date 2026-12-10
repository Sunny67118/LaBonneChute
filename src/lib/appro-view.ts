/** Vue Simple / Détaillée de l'approvisionnement (N3), mémorisée dans un cookie. */
export const APPRO_VIEW_COOKIE = "lbc_appro_vue";
export type ApproView = "simple" | "detaille";
export const parseApproView = (v: string | undefined): ApproView => (v === "detaille" ? "detaille" : "simple");
