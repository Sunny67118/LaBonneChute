import { test, expect } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://localhost:3000";

for (const theme of ["dark", "light"] as const) {
  test(`logo officiel adapté au thème ${theme}`, async ({ page, context }) => {
    await context.addCookies([{ name: "lbc_theme", value: theme, url: base }]);
    await page.goto("/");
    await expect(page.locator("header img:visible").first()).toHaveAttribute("src", theme === "dark" ? /_white\.svg$/ : /chute\.svg$/);
  });
}

test("icônes PWA, favicon et image de partage servis", async ({ request, page }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  const purposes = manifest.icons.map((i: { purpose: string }) => i.purpose);
  expect(purposes).toContain("maskable");
  for (const i of manifest.icons) expect((await request.get(i.src)).status()).toBe(200);
  await page.goto("/");
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /opengraph-image/);
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
});
