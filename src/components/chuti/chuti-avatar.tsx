"use client";
import { ChutiBase, type ChutiProps } from "./chuti-base";

/** Avatar « tête et casque » de Chuti (avatar, bubble, mini) : n'embarque pas le corps pleine taille. */
export function ChutiAvatar(props: Omit<ChutiProps, "variant"> & { variant?: "avatar" | "bubble" | "mini" }) {
  return <ChutiBase variant="avatar" {...props} />;
}
