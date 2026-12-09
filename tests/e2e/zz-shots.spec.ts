import { test } from "@playwright/test";
const OUT = "/private/tmp/claude-501/s/713662469863/scratchpad/shots";
const USER = process.env.SHOT_USER ?? "vendeur@demo";
const URLS = (process.env.SHOT_URLS ?? "/app/vendre").split(",");
const W = Number(process.env.SHOT_W ?? 1440);
test.use({ viewport: { width: W, height: 900 }, isMobile: W < 600, hasTouch: W < 600 });
test("shots", async ({ page }) => {
  page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
  page.on("console", (m) => m.type() === "error" && console.log("CONSOLE", m.text().slice(0, 200)));
  if (USER !== "none") {
    await page.goto("/connexion");
    await page.getByLabel("E-mail", { exact: true }).fill(USER);
    await page.getByLabel("Mot de passe").fill("demo1234");
    await page.getByRole("button", { name: "Se connecter" }).click();
    await page.waitForURL(/\/app|admin/);
  }
  for (const u of URLS) {
    const r = await page.goto(u);
    await page.waitForTimeout(1600);
    console.log("URL", u, r?.status(), page.url());
    await page.screenshot({ path: `${OUT}/${u.replace(/\W+/g, "_")}_${W}.png`, fullPage: process.env.SHOT_FULL === "1" });
  }
});
