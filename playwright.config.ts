import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.E2E_PORT ?? 3200);
const external = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: external ?? `http://localhost:${port}`, locale: "fr-FR", trace: "retain-on-failure" },
  projects: [{ name: "mobile-chromium", use: { ...devices["Pixel 7"] } }],
  // Sans E2E_BASE_URL : démarre l'application avec une base PGlite dédiée, sans aucune clé (modes dégradés).
  webServer: external
    ? undefined
    : {
        command: `npx next dev -p ${port}`,
        url: `http://localhost:${port}/api/health`,
        timeout: 180_000,
        reuseExistingServer: !process.env.CI,
        env: { PGLITE_DIR: ".data/pglite-e2e", STORAGE_DIR: ".data/storage-e2e", DISABLE_PUBLIC_APIS: "true", ANTHROPIC_API_KEY: "", STRIPE_SECRET_KEY: "", RESEND_API_KEY: "" },
      },
});
