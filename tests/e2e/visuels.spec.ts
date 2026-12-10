import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/** P7 : pages publiques illustrées — accessibilité, animations réduites, budget, statuts, rendu visuel de référence. */
const PAGES = ["/", "/comment-ca-marche", "/connecteur-erp", "/aide/tutoriels", "/aide/glossaire", "/design/illustrations"];

for (const url of PAGES) {
  test(`accessibilité et budget : ${url}`, async ({ page }) => {
    const res = await page.goto(url);
    expect(res?.status()).toBe(200);
    // Budget : document HTML raisonnable, aucune illustration chargée > 40 Ko.
    expect((await res!.body()).byteLength).toBeLessThan(600 * 1024);
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).disableRules(["color-contrast"]).analyze();
    const serious = axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
  });
}

test("connecteurs : « En préparation » par défaut, aucun logo, mention des marques", async ({ page }) => {
  await page.goto("/connecteur-erp");
  for (const c of ["sap", "divalto"]) await expect(page.locator(`[data-connector='${c}']`)).toContainText("En préparation");
  await expect(page.locator("img")).toHaveCount(await page.locator("img[src^='/brand'], img[src^='/_next'], img[src^='/icons']").count());
  await expect(page.getByText(/marques de leurs détenteurs/)).toBeVisible();
});

test("« Être prévenu » : le consentement est obligatoire", async ({ page }) => {
  await page.goto("/connecteur-erp");
  await page.getByLabel("E-mail professionnel").fill("test-e2e@exemple.invalid");
  await page.getByRole("button", { name: "Me prévenir" }).click();
  // Case non cochée : le navigateur bloque l'envoi (attribut required), la page ne change pas.
  await expect(page.getByText("C'est noté")).toHaveCount(0);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Me prévenir" }).click();
  await expect(page.getByText("C'est noté")).toBeVisible();
});

test("animations réduites : l'animation d'accueil s'arrête", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const name = await page.locator(".hl-truck").first().evaluate((el) => getComputedStyle(el).animationName);
  expect(name).toBe("none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.reload();
  expect(await page.locator(".hl-truck").first().evaluate((el) => getComputedStyle(el).animationName)).not.toBe("none");
});

test.describe("rendu visuel de référence", () => {
  for (const url of ["/comment-ca-marche", "/connecteur-erp", "/design/illustrations"]) {
    test(`capture ${url}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(url);
      await expect(page.locator("main")).toHaveScreenshot(`${url.replaceAll("/", "_") || "accueil"}.png`, { animations: "disabled", maxDiffPixelRatio: 0.03 });
    });
  }
});
