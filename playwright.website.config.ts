import { randomUUID } from "node:crypto";
import { defineConfig } from "@playwright/test";
import { requireTestDatabaseUrl } from "./services/api/src/testing/postgres";

requireTestDatabaseUrl(process.env.TEST_DATABASE_URL);
process.env.LUMIO_WEBSITE_E2E_RUN_ID ??= `web-${randomUUID().slice(0, 8)}`;
export default defineConfig({
  testDir: "./tests/website",
  testMatch: "**/*.spec.ts",
  outputDir: "test-results/website",
  workers: 1,
  fullyParallel: false,
  timeout: 60000,
  expect: { timeout: 15000 },
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report/website", open: "never" }],
  ],
  use: {
    baseURL: "http://127.0.0.1:3433",
    channel: process.env.CI ? undefined : "chrome",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      command: "node services/api/dist/scripts/start-website-e2e.js",
      url: "http://127.0.0.1:3431/api/health",
      reuseExistingServer: false,
      timeout: 120000,
      gracefulShutdown: { signal: "SIGTERM", timeout: 10000 },
    },
    {
      command: "node scripts/start-admin-standalone.mjs",
      url: "http://127.0.0.1:3432/login",
      env: {
        API_ORIGIN: "http://127.0.0.1:3431",
        PORT: "3432",
        HOSTNAME: "127.0.0.1",
        NEXT_TELEMETRY_DISABLED: "1",
      },
      reuseExistingServer: false,
      timeout: 60000,
      gracefulShutdown: { signal: "SIGTERM", timeout: 10000 },
    },
    {
      command: "node tests/website/serve.mjs",
      url: "http://127.0.0.1:3433/",
      reuseExistingServer: false,
      timeout: 15000,
      gracefulShutdown: { signal: "SIGTERM", timeout: 3000 },
    },
  ],
});
