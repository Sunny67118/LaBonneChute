import { expect, test } from "@playwright/test";

const PUBLIC = ["/", "/tarifs", "/aide", "/connexion", "/inscription", "/statut", "/legal/cgu", "/legal/methodologie", "/api/docs", "/aide/radar"];
const SELLER = ["/app", "/app/vendre", "/app/vendre/declarer", "/app/vendre/lots", "/app/vendre/ventes", "/app/vendre/import", "/app/vendre/integrations", "/app/vendre/qr", "/app/documents", "/app/impact", "/app/abonnement", "/app/compte", "/app/notifications", "/app/messages", "/app/vendre/flux"];
const BUYER = ["/app/acheter", "/app/acheter/catalogue", "/app/acheter/favoris", "/app/acheter/achats", "/app/acheter/alertes", "/catalogue", "/app/acheter/approvisionnement", "/app/acheter/besoins"];
const ADMIN = ["/admin", "/admin/organisations", "/admin/lots", "/admin/transactions", "/admin/litiges", "/admin/matching", "/admin/referentiels", "/admin/regions", "/admin/prospects", "/admin/audit", "/admin/emails", "/admin/textes", "/admin/radar", "/admin/matieres"];

async function check(page: import("@playwright/test").Page, url: string) {
  const res = await page.goto(url);
  expect(res?.status(), url).toBeLessThan(400);
  await expect(page.locator("body")).not.toContainText("Application error");
  // Vocabulaire interdit par le cahier des charges
  await expect(page.locator("body")).not.toContainText(/crédit carbone|certificat carbone/i);
}

test("pages publiques", async ({ page }) => {
  for (const u of PUBLIC) await check(page, u);
});

for (const [email, urls] of [["vendeur@demo", SELLER], ["acheteur@demo", BUYER], ["admin@demo", ADMIN]] as const) {
  test(`pages ${email}`, async ({ page }) => {
    await page.goto("/connexion");
    await page.getByLabel("E-mail", { exact: true }).fill(email);
    await page.getByLabel("Mot de passe").fill("demo1234");
    await page.getByRole("button", { name: "Se connecter" }).click();
    await page.waitForURL(/\/app\/|\/admin/);
    for (const u of urls) await check(page, u);
  });
}
