import { expect, test, type Page } from "@playwright/test";
import path from "node:path";

async function login(page: Page, email: string) {
  await page.goto("/connexion");
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Mot de passe").fill("demo1234");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL(/\/app\/|\/admin/);
}

test("Parcours A : photo → lot publié → achat → paiement → documents → réception → paiement libéré", async ({ browser }) => {
  // 1. Le vendeur photographie sa benne et publie le lot
  const seller = await (await browser.newContext()).newPage();
  await login(seller, "vendeur@demo");
  await seller.goto("/app/vendre/declarer?mode=photo");
  await seller.locator('input[type="file"]').first().setInputFiles(path.join(__dirname, "fixtures/chutes.png"));
  await seller.getByRole("button", { name: "Analyser mes photos" }).click();
  await expect(seller.getByLabel("Matière")).toBeVisible({ timeout: 30_000 });
  await seller.getByLabel("Matière").selectOption("acier");
  await seller.getByLabel("Nuance / essence").fill("S235 E2E");
  await seller.getByLabel("Poids estimé (kg)").fill("1000");
  await seller.getByRole("button", { name: "Continuer" }).click();
  await seller.getByRole("spinbutton", { name: "Prix (€/t)" }).fill("400");
  await seller.getByRole("button", { name: "Continuer" }).click();
  await seller.getByRole("button", { name: /Publier le lot/ }).click();
  await seller.waitForURL(/\/lots\/[0-9a-f-]{36}/);
  await expect(seller.getByText("Lot publié")).toBeVisible();
  const lotId = seller.url().match(/lots\/([0-9a-f-]{36})/)![1];

  // 2. L'acheteur (Haguenau, ~30 km) achète le lot
  const buyer = await (await browser.newContext()).newPage();
  await login(buyer, "acheteur@demo");
  await buyer.goto(`/catalogue/${lotId}`);
  await expect(buyer.getByText(/S235 E2E/).first()).toBeVisible();
  await buyer.getByRole("button", { name: /Acheter|Payer en ligne/ }).click();
  await buyer.waitForURL(/\/paiement\//);
  // 400 €/t × 1 t = 400 € + 6 % de frais de service = 424 €
  await expect(buyer.getByText(/424,00/).first()).toBeVisible();
  await buyer.getByRole("button", { name: "Confirmer le paiement simulé" }).click();
  await buyer.waitForURL(/\/achats\//);

  // 3. Les documents sont générés
  await expect(buyer.getByRole("link", { name: /Certificat de cession/ }).first()).toBeVisible();
  await expect(buyer.getByRole("link", { name: /Facture/ }).first()).toBeVisible();

  // 4. Réception avec poids réel → paiement libéré
  await buyer.getByLabel("Poids réel pesé (kg)").fill("980");
  await buyer.getByRole("button", { name: /Matière reçue et conforme/ }).click();
  await expect(buyer.getByText(/paiement libéré/i).first()).toBeVisible();
});
