import { expect, test, type Page } from "@playwright/test";
import path from "node:path";

async function login(page: Page, email: string) {
  await page.goto("/connexion");
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Mot de passe").fill("demo1234");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL(/\/app\/|\/admin/);
}

const fixture = path.join(__dirname, "fixtures/chutes.png");

test("catalogue : chaque carte affiche une vraie photo responsive (<img> AVIF/WebP), pas une illustration", async ({ page }) => {
  await login(page, "acheteur@demo");
  await page.goto("/app/acheter");
  const imgs = page.getByTestId("lot-photo");
  await expect(imgs.first()).toBeVisible();
  expect(await imgs.count()).toBeGreaterThan(3);
  const first = imgs.first();
  await expect(first).toHaveJSProperty("complete", true);
  expect(await first.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(100);
  const sources = await page.locator("picture source[type='image/avif']").first().getAttribute("srcset");
  expect(sources).toMatch(/-400\.avif.*400w.*-800\.avif.*800w.*-1600\.avif.*1600w/);
});

test("déclarer : 2 photos, couverture modifiable, suppression, puis analyse", async ({ page }) => {
  await login(page, "vendeur@demo");
  await page.goto("/app/vendre/declarer?mode=photo");
  await expect(page.getByRole("button", { name: "Analyser mes photos" })).toBeDisabled();
  await page.getByTestId("photo-input").setInputFiles([fixture, fixture]);
  const items = page.getByTestId("photo-item");
  await expect(items).toHaveCount(2);
  await expect(page.getByText("2/8 photos")).toBeVisible({ timeout: 20_000 });
  await expect(items.first().getByText("Couverture")).toBeVisible();
  const secondSrc = await items.nth(1).locator("img").getAttribute("src");
  await page.getByRole("button", { name: "Utiliser la photo 2 comme couverture" }).click();
  await expect(items.first().locator("img")).toHaveAttribute("src", secondSrc!);
  await page.getByRole("button", { name: "Supprimer la photo 2" }).click();
  await expect(items).toHaveCount(1);
  await page.getByRole("button", { name: "Analyser mes photos" }).click();
  await expect(page.getByRole("heading", { name: "Vérifiez la proposition" })).toBeVisible({ timeout: 40_000 });
});

test("téléversement : un faux JPEG est refusé côté serveur", async ({ page }) => {
  await login(page, "vendeur@demo");
  await page.goto("/app/vendre/declarer?mode=photo");
  await page.getByTestId("photo-input").setInputFiles({ name: "piege.jpg", mimeType: "image/jpeg", buffer: Buffer.from("<script>alert(1)</script> pas une image") });
  await expect(page.getByRole("alert").filter({ hasText: /Format non pris en charge/ })).toBeVisible({ timeout: 15_000 });
});

test("API interne photos : non connecté → 401 ; autre organisation → introuvable", async ({ page, request }) => {
  const anon = await request.post("/api/photos", { multipart: { file: { name: "a.png", mimeType: "image/png", buffer: Buffer.from("x") } }, headers: { Origin: "http://localhost:3123" } });
  expect(anon.status()).toBe(401);
  await login(page, "mixte@demo");
  const r = await page.request.delete("/api/photos/00000000-0000-4000-8000-000000000000", { headers: { Origin: new URL(page.url()).origin } });
  expect(r.status()).toBe(422);
});
