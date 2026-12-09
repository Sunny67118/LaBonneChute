/**
 * Drapeau DEMO_MODE : affiche le panneau des comptes de démonstration et autorise la création
 * des comptes de démo par le seed. Activé par défaut tant que DEMO_MODE n'est pas explicitement
 * passé à "false" (voir la checklist de mise en production dans SECURITY.md).
 */
export function isDemoMode(): boolean {
  return (process.env.DEMO_MODE ?? "true").trim().toLowerCase() !== "false";
}
