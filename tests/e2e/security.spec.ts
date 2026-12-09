import { expect, test, type Page } from "@playwright/test";

async function tryLogin(page: Page, email: string, password: string) {
  await page.goto("/connexion");
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Mot de passe").fill(password);
  await page.getByRole("button", { name: "Se connecter" }).click();
}

test("pas d'énumération des comptes : même message pour un compte existant ou non", async ({ page }) => {
  await tryLogin(page, "vendeur@demo", "mauvais-mot-de-passe");
  await page.waitForURL(/erreur=/);
  const a = new URL(page.url()).searchParams.get("erreur");
  await tryLogin(page, "personne-inconnue@example.org", "mauvais-mot-de-passe");
  await page.waitForURL(/erreur=/);
  const b = new URL(page.url()).searchParams.get("erreur");
  expect(a).toBeTruthy();
  expect(a).toBe(b);
});

test("en-têtes de sécurité et CSP à nonce sur les pages", async ({ request }) => {
  const r = await request.get("/connexion");
  const h = r.headers();
  expect(h["content-security-policy"]).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["strict-transport-security"]).toContain("max-age=");
});

test("contrôle d'accès : pages privées, IDOR, fichiers et CSRF", async ({ page, request }) => {
  // Non connecté : redirection vers la connexion
  const anon = await request.get("/app/vendre/lots", { maxRedirects: 0 });
  expect([302, 303, 307, 308]).toContain(anon.status());

  // Fichier privé sans signature : refusé
  expect((await request.get("/api/files/lots/inexistant/photo.jpg")).status()).toBe(403);

  // CSRF : POST d'API interne sans en-tête Origin → refusé
  expect((await request.post("/api/pricing/suggest", { data: {} })).status()).toBe(403);

  // IDOR : une autre organisation vendeuse tente d'ouvrir la fiche vendeur d'un lot qui ne lui appartient pas
  await tryLogin(page, "vendeur@demo", "demo1234");
  await page.waitForURL(/\/app/);
  await page.goto("/app/vendre/lots");
  const href = await page.locator('a[href^="/app/vendre/lots/"]').first().getAttribute("href");
  await page.context().clearCookies();
  await tryLogin(page, "mixte@demo", "demo1234");
  await page.waitForURL(/\/app/);
  const r = await page.goto(href!);
  expect(r?.status()).toBe(404);
  expect(r?.headers()["cache-control"]).toContain("no-store");
});
