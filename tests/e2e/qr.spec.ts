import { expect, test } from "@playwright/test";

test.describe("grand écran", () => {
  test.use({ viewport: { width: 1366, height: 900 }, isMobile: false, hasTouch: false });
  test("le QR « Ouvrir sur mon téléphone » est sur l'accueil public, vers l'accueil HTTPS sans paramètre", async ({ page }) => {
    await page.goto("/");
    const box = page.getByTestId("open-on-phone");
    await expect(box).toBeVisible();
    await expect(box).toContainText("Scannez avec l'appareil photo de votre iPhone");
    const url = await page.getByTestId("home-qr").getAttribute("data-url");
    expect(url).toMatch(/^https:\/\/[^/?#]+\/$/);
    await expect(page.getByTestId("home-qr").locator("svg")).toBeVisible();
  });
});

test("sur mobile, l'encart QR est masqué", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("open-on-phone")).toBeHidden();
});
