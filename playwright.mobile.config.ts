import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { requireTestDatabaseUrl } from "./services/api/src/testing/postgres";

requireTestDatabaseUrl(process.env.TEST_DATABASE_URL);
process.env.LUMIO_E2E_RUN_ID ??= `mobile-${randomUUID().slice(0, 8)}`;

export default defineConfig({
  globalSetup: resolve(__dirname, "tests/mobile/auth-pacing-setup.mjs"),
  testDir: "./tests/mobile",
  testMatch: "*.spec.ts",
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  timeout: 60_000,
  expect: { timeout: 15_000 },
  outputDir: "test-results/mobile",
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report/mobile", open: "never" }],
    ["junit", { outputFile: "test-results/mobile-e2e.xml" }],
  ],
  use: {
    ...devices["iPhone 13"],
    defaultBrowserType: "chromium",
    baseURL: "http://127.0.0.1:3422",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      command: "node services/api/dist/scripts/start-admin-e2e.js",
      url: "http://127.0.0.1:3411/api/health",
      reuseExistingServer: false,
      timeout: 120_000,
      gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
    },
    {
      command:
        "pnpm --filter @lumio/mobile build && node tests/mobile/serve.mjs",
      env: { EXPO_PUBLIC_API_BASE: "/api", EXPO_NO_DOTENV: "1", CI: "1" },
      url: "http://127.0.0.1:3422/login",
      reuseExistingServer: false,
      timeout: 180_000,
      gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
    },
  ],
});
