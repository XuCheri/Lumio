import { spawnSync } from "node:child_process";

if (!process.env.TEST_DATABASE_URL) {
  throw new Error(
    "TEST_DATABASE_URL must point to an isolated lumio_test database",
  );
}
const env = {
  ...process.env,
  API_ORIGIN: "http://127.0.0.1:3431",
  NEXT_TELEMETRY_DISABLED: "1",
};
for (const args of [
  ["exec", "node", "--test", "tests/website/api-session.test.mjs"],
  ["--filter", "@lumio/api", "build"],
  ["--filter", "@lumio/admin", "build"],
  ["exec", "playwright", "test", "--config", "playwright.website.config.ts"],
]) {
  const result = spawnSync("pnpm", args, {
    env,
    stdio: "inherit",
    timeout: 600000,
  });
  if (result.error || result.status !== 0) {
    process.exitCode = result.status || 1;
    break;
  }
}
