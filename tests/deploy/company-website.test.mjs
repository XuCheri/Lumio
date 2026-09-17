import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

test("company website publisher preserves and recovers releases", () => {
  const result = spawnSync(
    "python3",
    ["-B", "tests/deploy/test_company_website.py"],
    {
      encoding: "utf8",
      timeout: 30000,
      maxBuffer: 1024 * 1024,
    },
  );
  assert.equal(
    result.status,
    0,
    result.error?.message || result.stdout + result.stderr,
  );
});
