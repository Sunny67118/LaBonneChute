import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "server-only": path.resolve(import.meta.dirname, "tests/support/empty.ts"),
    },
  },
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts", "tests/security/**/*.test.ts"],
    environment: "node",
    testTimeout: 60_000,
    hookTimeout: 120_000,
    fileParallelism: false,
    env: { PGLITE_DIR: "memory", STORAGE_DIR: "/tmp/lbc-test-storage", DISABLE_PUBLIC_APIS: "true", AUTO_SEED: "false", APP_SECRET: "test-secret", TZ: "Europe/Paris" },
  },
});
