import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/admin-deployment",
  outputDir: "test-results/admin-deployment",
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [
    ["list"],
    [
      "html",
      { outputFolder: "playwright-report/admin-deployment", open: "never" },
    ],
  ],
  use: {
    baseURL: "http://localhost:3442",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
