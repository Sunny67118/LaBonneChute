import { redirect } from "next/navigation";

/**
 * Anciens QR d'atelier imprimés (avec jeton) : redirection simple vers la déclaration, qui exige une connexion.
 * Le jeton n'est plus lu ni vérifié (il ne révèle plus le nom de l'atelier et ne donne aucun accès).
 */
export default function Page() {
  redirect("/app/vendre/declarer");
}
