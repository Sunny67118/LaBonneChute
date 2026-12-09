import { redirect } from "next/navigation";

/** L'import Excel / CSV vit désormais dans « Déclarer des chutes » (onglet dédié). */
export default function Page() {
  redirect("/app/vendre/declarer?mode=excel");
}
