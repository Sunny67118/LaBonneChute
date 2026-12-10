import { expect, test } from "@playwright/test";

test("recherche intelligente : un usage décrit en français trouve la bonne matière", async ({ page }) => {
  test.setTimeout(120_000);
  const url = `/catalogue?q=${encodeURIComponent("plaques transparentes pour une vitrine")}`;
  // Au premier appel, le modèle peut encore se charger : la page répond alors par mots-clés. On réessaie.
  await expect(async () => {
    await page.goto(url);
    await expect(page.getByTestId("search-mode")).toHaveAttribute("data-mode", "semantique", { timeout: 2_000 });
  }).toPass({ timeout: 90_000, intervals: [2_000, 5_000] });
  await expect(page.getByText("Recherche intelligente", { exact: false })).toBeVisible();
  const first = page.locator('article a[aria-label]').first();
  await expect(first).toHaveAttribute("aria-label", /PMMA|Polycarbonate/);
  // Une requête sans rapport avec le catalogue ne renvoie rien plutôt que du hors-sujet.
  await page.goto(`/catalogue?q=${encodeURIComponent("mousse")}`);
  await expect(page.getByText("Aucun lot ne correspond à votre recherche")).toBeVisible();
});
