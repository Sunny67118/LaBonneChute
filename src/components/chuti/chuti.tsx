"use client";
import { ChutiBase, type ChutiProps } from "./chuti-base";
import { ChutiBody } from "./chuti-body.generated";

export { CHUTI_ALT, type ChutiState, type ChutiVariant } from "./chuti-base";

/**
 * <Chuti variant="full|avatar|bubble|mini" state="…" size={…} /> — dessin officiel complet.
 * Pour le bouton flottant et les petites tailles, préférer <ChutiAvatar /> (sans le corps : plus léger).
 */
export function Chuti(props: ChutiProps) {
  return <ChutiBase {...props} Body={ChutiBody} />;
}
