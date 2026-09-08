import { randomUUID } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";
import { requireTestDatabaseUrl } from "./services/api/src/testing/postgres";

requireTestDatabaseUrl(process.env.TEST_DATABASE_URL);
process.env.LUMIO_E2E_RUN_ID ??= `e2e-${randomUUID().slice(0, 8)}`;
process.env.LUMIO_E2E_DRAW_AT ??= new Date().toISOString();

export default defineConfig({
  testDir: "./tests/e2e",
  outputDir: "test-results/admin",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report/admin", open: "never" }],
    ["junit", { outputFile: "test-results/admin-e2e.xml" }],
  ],
  use: {
    baseURL: "http://127.0.0.1:3412",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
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
        "pnpm --filter @lumio/admin build && node scripts/start-admin-standalone.mjs",
      url: "http://127.0.0.1:3412/login",
      env: {
        API_ORIGIN: "http://127.0.0.1:3411",
        NEXT_TELEMETRY_DISABLED: "1",
        HOSTNAME: "127.0.0.1",
        PORT: "3412",
      },
      reuseExistingServer: false,
      timeout: 180_000,
      gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
    },
  ],
});
