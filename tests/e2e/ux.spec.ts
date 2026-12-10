import { expect, test, type Page } from "@playwright/test";

/**
 * Recette UX automatisée (Prompt 5, N3 — voir docs/RECETTE-UX.md).
 * Nécessite le jeu de démonstration étendu (compte connecte@demo).
 */

async function login(page: Page, email: string) {
  await page.goto("/connexion");
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Mot de passe").fill("demo1234");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL(/\/app\/|\/admin/);
}

const skipTour = (page: Page) => page.addInitScript(() => localStorage.setItem("lbc_tour_besoin", "done"));

// Une seule connexion pour toute la recette (limite de tentatives de connexion par compte) : cookies partagés.
let cookies: Awaited<ReturnType<import("@playwright/test").BrowserContext["cookies"]>> = [];
test.describe.configure({ mode: "serial" });
test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await login(page, "connecte@demo");
  cookies = await page.context().cookies();
  await page.close();
});
test.beforeEach(async ({ context }) => {
  await context.addCookies(cookies);
});

test("test des 5 secondes : verdict lisible sans défiler, action principale visible", async ({ page }) => {
  await skipTour(page);
  await page.goto("/app/acheter/approvisionnement");
  await page.getByText("Inox pour les cuves").click();
  const verdict = page.locator("#verdict");
  await expect(verdict).toBeVisible({ timeout: 5_000 });
  await expect(verdict).toBeInViewport();
  // Feu + icône + texte : l'information ne repose pas sur la couleur seule.
  await expect(verdict.getByText(/^(Couvert|À surveiller|Risque de manque|À compléter)$/)).toBeVisible();
  await expect(verdict.locator("p")).toContainText(/chances? sur 10/);
  // Une seule action principale : la première de « Que faire maintenant ? ».
  const actions = page.locator("#que-faire li");
  expect(await actions.count()).toBeGreaterThanOrEqual(1);
  expect(await actions.count()).toBeLessThanOrEqual(3);
  await expect(page.locator("#que-faire a.bg-accent")).toHaveCount(1);
});

test("au plus 5 blocs par écran", async ({ page }) => {
  await skipTour(page);
  for (const url of ["/app/acheter/approvisionnement"]) {
    await page.goto(url);
    expect(await page.locator("[data-screen] > *:visible").count()).toBeLessThanOrEqual(5);
  }
  await page.getByText("Acier courant pour la production").first().click();
  await expect(page.locator("[data-screen='besoin']")).toBeVisible();
  expect(await page.locator("[data-screen='besoin'] > *:visible").count()).toBeLessThanOrEqual(5);
});

test("test des 3 clics : du tableau de bord au verdict, et création d'un besoin en 3 clics", async ({ page }) => {
  await skipTour(page);
  await page.goto("/app/acheter");
  let clicks = 0;
  await page.getByRole("link", { name: /Acier courant pour la production/ }).click();
  clicks++;
  await expect(page.locator("#verdict")).toBeVisible();
  expect(clicks).toBeLessThanOrEqual(3);

  // Création : modèle (1) → Continuer (2) → Créer mon besoin (3).
  await page.goto("/app/acheter/approvisionnement");
  clicks = 0;
  await page.getByRole("button", { name: "Inox", exact: true }).click();
  clicks++;
  await page.getByRole("button", { name: "Continuer" }).click();
  clicks++;
  await page.getByRole("button", { name: "Créer mon besoin" }).click();
  clicks++;
  await page.waitForURL(/\/app\/acheter\/approvisionnement\/[0-9a-f-]{36}/);
  expect(clicks).toBe(3);
  await expect(page.locator("#verdict")).toBeVisible();

  // Retour immédiat + « Annuler » : ajouter une source puis annuler.
  const add = page.locator("#sources-compatibles").getByRole("button", { name: "Ajouter" }).first();
  if (await add.count()) {
    await add.click();
    await expect(page.getByText("Source ajoutée à votre besoin.")).toBeVisible();
    await page.getByRole("button", { name: "Annuler" }).click();
    await expect(page.getByText("Action annulée.")).toBeVisible();
  }
  // Nettoyage : le besoin de test est supprimé.
  await page.getByText("Plus d'actions").click();
  await page.getByRole("button", { name: "Supprimer" }).click();
  await page.waitForURL(/\/app\/acheter\/approvisionnement(\?|$)/);
});

test("vue Simple / Détaillé mémorisée", async ({ page }) => {
  await skipTour(page);
  await page.goto("/app/acheter/approvisionnement");
  await page.getByRole("button", { name: "Détaillé" }).click();
  await expect(page.getByRole("button", { name: "Détaillé" })).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.getByRole("button", { name: "Détaillé" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Simple" }).click();
  await expect(page.getByRole("button", { name: "Simple" })).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.getByRole("button", { name: "Simple" })).toHaveAttribute("aria-pressed", "true");
});

test("visite guidée en 4 étapes, une seule fois", async ({ page }) => {
  await page.goto("/app/acheter/approvisionnement");
  await page.getByText("Acier courant pour la production").first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Étape 1 sur 4");
  for (let i = 0; i < 3; i++) await dialog.getByRole("button", { name: "Suivant" }).click();
  await expect(dialog).toContainText("Étape 4 sur 4");
  await dialog.getByRole("button", { name: "Terminer" }).click();
  await page.reload();
  await expect(page.locator("#verdict")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("bulles « ? » et glossaire", async ({ page }) => {
  await skipTour(page);
  await page.goto("/app/acheter/approvisionnement");
  await page.getByText("Acier courant pour la production").first().click();
  await page.getByLabel("Qu'est-ce que « Cas prudent » ?").click();
  await expect(page.getByRole("note").filter({ hasText: "1 fois sur 10" }).first()).toBeVisible();
  await page.goto("/aide/glossaire");
  for (const t of ["Source régulière", "Mon besoin", "Cas prudent", "Cas probable", "Cas favorable", "Fiabilité de la source"]) await expect(page.locator("dt", { hasText: t }).first()).toBeVisible();
});
