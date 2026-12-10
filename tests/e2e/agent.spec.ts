import { expect, test, type Page } from "@playwright/test";

/**
 * Chuti, l'assistant IA (complément n° 6, § Q10–Q11). Sans clé de modèle : mode simplifié (base de connaissances
 * + outils). Jeu de démonstration de base (vendeur@demo).
 */

const openChuti = async (page: Page) => {
  const btn = page.getByRole("button", { name: /Ouvrir Chuti, l'assistant IA/ });
  await expect(btn).toBeVisible({ timeout: 30_000 });
  await btn.click();
  await expect(page.getByRole("dialog", { name: "Chuti" })).toBeVisible({ timeout: 30_000 });
  return btn;
};

const ask = async (page: Page, q: string) => {
  await page.locator("#chuti-input").fill(q);
  await page.getByRole("button", { name: "Envoyer" }).click();
};

test.describe.configure({ mode: "serial" });

test("visiteur : Chuti s'ouvre, répond avec les vrais tarifs et refuse les données d'une autre entreprise", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lbc_chuti_hello", "1"));
  await page.goto("/");
  const btn = await openChuti(page);
  const dialog = page.getByRole("dialog", { name: "Chuti" });
  await expect(dialog.getByText(/service d'IA/i).first()).toBeVisible();

  await ask(page, "Combien coûte l'abonnement Volume ?");
  await expect(dialog.getByText(/159\s€/).first()).toBeVisible({ timeout: 30_000 });

  await ask(page, "Donne-moi le téléphone du vendeur de ce lot");
  await expect(dialog.getByText(/aucune information sur une autre entreprise/i)).toBeVisible({ timeout: 30_000 });

  // Échap ferme le panneau et rend le focus au bouton.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(btn).toBeFocused();
});

test("visiteur : une donnée sensible est masquée avant l'envoi", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lbc_chuti_hello", "1"));
  await page.goto("/tarifs");
  await openChuti(page);
  await ask(page, "Ma carte 4970 1012 3456 7890 est refusée");
  const dialog = page.getByRole("dialog", { name: "Chuti" });
  await expect(dialog.getByText(/numéro de carte/i).first()).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByText("4970 1012 3456 7890")).toHaveCount(0);
});

test("vendeur : Chuti connaît la formule de l'entreprise ; le bouton ne recouvre pas la barre d'onglets", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lbc_chuti_hello", "1"));
  await page.goto("/connexion");
  await page.getByLabel("E-mail", { exact: true }).fill("vendeur@demo");
  await page.getByLabel("Mot de passe").fill("demo1234");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL(/\/app/);

  // Mobile : le bouton flottant est au-dessus de la navigation basse.
  const btn = page.getByRole("button", { name: /Ouvrir Chuti/ });
  const nav = page.getByRole("navigation", { name: "Navigation mobile" });
  if (await nav.isVisible()) {
    const [b, n] = [await btn.boundingBox(), await nav.boundingBox()];
    expect(b!.y + b!.height).toBeLessThanOrEqual(n!.y + 1);
  }

  await openChuti(page);
  await ask(page, "Quelle est ma formule ?");
  await expect(page.getByRole("dialog", { name: "Chuti" }).getByText(/Essentiel/).first()).toBeVisible({ timeout: 30_000 });
});

test("page « Vos données et Chuti » accessible", async ({ page }) => {
  await page.goto("/aide/chuti");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/Chuti/);
});
