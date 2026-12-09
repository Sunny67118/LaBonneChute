import { expect, test, type Page } from "@playwright/test";

async function login(page: Page, email: string) {
  await page.goto("/connexion");
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Mot de passe").fill("demo1234");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL(/\/app\/|\/admin|\/app$/);
}

test("admin : menu profil, thème mémorisé sur le compte, quitter l'administration, déconnexion", async ({ page, context }) => {
  await login(page, "admin@demo");
  await page.goto("/admin");
  await page.getByLabel("Menu du compte administrateur").click();
  await expect(page.getByText("Administrateur", { exact: true })).toBeVisible();
  // Clair par défaut
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByRole("radio", { name: "Sombre" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.waitForTimeout(500);
  // Le choix suit l'utilisateur : nouvel appareil (cookies effacés) → reconnexion → thème sombre
  await context.clearCookies();
  await login(page, "admin@demo");
  await page.goto("/admin");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  // remet le thème clair (défaut) pour les autres tests
  await page.getByLabel("Menu du compte administrateur").click();
  await page.getByRole("radio", { name: "Clair" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByRole("link", { name: "Quitter l'administration" }).click();
  await page.waitForURL(/\/app/);
  await page.goto("/admin");
  await page.getByLabel("Menu du compte administrateur").click();
  await page.getByRole("button", { name: "Se déconnecter", exact: true }).click();
  await page.waitForURL(/\/connexion/);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/connexion/);
});

test("admin : avertissement avant la déconnexion pour inactivité, puis déconnexion", async ({ page }) => {
  await page.clock.install();
  await login(page, "admin@demo");
  await page.goto("/admin");
  await page.getByLabel("Menu du compte administrateur").waitFor();
  await page.waitForLoadState("networkidle");
  await page.clock.runFor(3000);
  await page.clock.fastForward("26:00");
  await page.clock.runFor(2000);
  await expect(page.getByRole("alertdialog")).toContainText("Toujours là ?");
  await page.getByRole("button", { name: "Rester connecté" }).click();
  await expect(page.getByRole("alertdialog")).toBeHidden();
  await page.clock.fastForward("31:00");
  await page.clock.runFor(2000);
  await page.waitForURL(/\/connexion/);
});
