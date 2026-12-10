import { expect, test } from "@playwright/test";

// La visite guidée s'affiche une fois : marquée comme vue pour les parcours fonctionnels (testée dans ux.spec.ts).
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lbc_tour_besoin", "done"));
});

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

// Nécessite le jeu étendu (npm run seed:demo-large, ou /admin/radar) : compte connecte@demo.
test("Connecté : besoins contrastés, couverture, scénario, fiche source", async ({ page }) => {
  await login(page, "connecte@demo");
  await page.goto("/app/acheter/approvisionnement");
  await expect(page.getByText("Données de démonstration").first()).toBeVisible();
  for (const n of ["bien couvert", "à surveiller", "non couvert", "source saisonnière", "une source dominante", "nouveau besoin"])
    await expect(page.getByText(new RegExp(n)).first()).toBeVisible();
  await page.getByText("Acier courant pour la production").click();
  await expect(page.locator("#verdict")).toContainText(/couvert/i);
  await expect(page.getByRole("heading", { name: /Ce que vos sources devraient fournir/ })).toBeVisible();
  await page.getByText("Voir le détail : dépendance, scénarios").click();
  await page.getByLabel("Besoin multiplié par").fill("2");
  await page.getByRole("button", { name: "Simuler" }).click();
  await expect(page.getByText("Scénario simulé")).toBeVisible();
  await page.locator("#mes-sources a[href^='/app/acheter/sources/']").first().click();
  await page.waitForURL(/\/app\/acheter\/sources\//);
  await expect(page.getByText("Comment est calculée la fiabilité ?")).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Application error");
});

test("vendeur : mes sources régulières et détail", async ({ page }) => {
  await login(page, "vendeur@demo");
  await page.goto("/app/vendre/flux");
  await page.getByText("Chutes S235 8–12 mm").click();
  await expect(page.getByText("Ce que voient les acheteurs")).toBeVisible();
  await expect(page.getByText("Détail de la fiabilité")).toBeVisible();
});
