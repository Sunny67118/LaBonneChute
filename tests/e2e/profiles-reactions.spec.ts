import { expect, test, type Page } from "@playwright/test";

async function login(page: Page, email: string) {
  await page.goto("/connexion");
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Mot de passe").fill("demo1234");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL(/\/app/);
}

test("profil cliquable (tiroir accessible) et réactions emoji dans une conversation", async ({ page }) => {
  await login(page, "acheteur@demo");
  await page.goto("/app/acheter/achats");
  const href = await page.locator('a[href^="/app/acheter/achats/"]').first().getAttribute("href");
  expect(href).toBeTruthy();
  await page.goto(href!);

  // Profil de la contrepartie : tiroir, focus géré, Échap ferme et rend le focus.
  const trigger = page.getByTestId("profile-link").first();
  await trigger.click();
  const drawer = page.getByRole("dialog");
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole("button", { name: "Fermer le profil" })).toBeFocused();
  await expect(drawer.getByText("Membre depuis")).toBeVisible();
  await expect(drawer.getByRole("link", { name: "Voir la page complète" })).toHaveAttribute("href", /\/organisations\/[0-9a-f-]{36}$/);
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(trigger).toBeFocused();

  // Message puis réaction : ajout, compteur, mise en évidence, retrait (bascule).
  const body = `Test réaction ${Date.now()}`;
  await page.getByLabel("Votre message").fill(body);
  await page.getByLabel("Votre message").press("Tab");
  await page.getByLabel("Envoyer", { exact: true }).click();
  const msg = page.getByTestId("message").filter({ hasText: body });
  await expect(msg).toBeVisible();
  await msg.getByRole("button", { name: "Réagir au message" }).click();
  await msg.getByRole("button", { name: "Réagir avec 👍" }).click();
  const chip = msg.getByTestId("reaction-chip");
  await expect(chip).toHaveCount(1);
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect(chip).toContainText("1");
  // Persisté : visible après rechargement.
  await page.reload();
  await expect(page.getByTestId("message").filter({ hasText: body }).getByTestId("reaction-chip")).toHaveCount(1);
  await page.getByTestId("message").filter({ hasText: body }).getByTestId("reaction-chip").click();
  await expect(page.getByTestId("message").filter({ hasText: body }).getByTestId("reaction-chip")).toHaveCount(0);
});

test("page publique d'une organisation : aucune coordonnée", async ({ page }) => {
  await page.goto("/catalogue");
  await page.locator('a[href^="/catalogue/"]').first().click();
  await page.getByTestId("profile-link").first().click();
  await page.getByRole("link", { name: "Voir la page complète" }).click();
  await page.waitForURL(/\/organisations\//);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("Lots en ligne")).toBeVisible();
  const text = await page.locator("main").innerText();
  expect(text).not.toMatch(/@|\b\d{14}\b|\b0[1-9](?:[ .]?\d{2}){4}\b/);
});
