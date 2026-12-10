import { expect, test } from "@playwright/test";

async function login(page: import("@playwright/test").Page, email: string) {
  await page.goto("/connexion");
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Mot de passe").fill("demo1234");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL(/\/app\/|\/admin/);
}

test("acheteur Essentiel : aperçu verrouillé, pas de prévision", async ({ page }) => {
  await login(page, "acheteur@demo");
  await page.goto("/app/acheter/approvisionnement");
  await expect(page.getByRole("heading", { name: "Prévisions d'approvisionnement" })).toBeVisible();
  await expect(page.getByText("Passer à Connecté").first()).toBeVisible();
  await expect(page.getByText("Probabilité de couvrir le besoin")).toHaveCount(0);
});

test.skip("acheteur : besoin de démonstration, couverture, scénario, fiche source", async ({ page }) => {
  await login(page, "acheteur@demo");
  await page.goto("/app/acheter/approvisionnement");
  await expect(page.getByText("Données de démonstration").first()).toBeVisible();
  await page.getByText("Acier de construction pour l'atelier").click();
  await expect(page.getByRole("heading", { name: /Couverture prévue/ })).toBeVisible();
  await expect(page.getByText("Probabilité de couvrir le besoin")).toBeVisible();
  await page.getByLabel("Besoin multiplié par").fill("2");
  await page.getByRole("button", { name: "Simuler" }).click();
  await expect(page.getByText("Scénario simulé")).toBeVisible();
  const src = page.locator("a[href^='/app/acheter/sources/']").first();
  await src.click();
  await expect(page.getByText("Comment est calculé ce score ?")).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Application error");
});

test("vendeur : mes flux et détail", async ({ page }) => {
  await login(page, "vendeur@demo");
  await page.goto("/app/vendre/flux");
  await page.getByText("Chutes S235 8–12 mm").click();
  await expect(page.getByText("Ce que voient les acheteurs")).toBeVisible();
  await expect(page.getByText("Détail du score")).toBeVisible();
});
