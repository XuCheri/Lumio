import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

function classify(input) {
  const result = spawnSync("bash", ["deploy/scripts/diagnose-api.sh", "--classify-only"], { input, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  return result.stdout.trim().split("\n").sort();
}

test("诊断只输出固定类别，原始日志及模拟敏感值不会离开过滤器", () => {
  assert.deepEqual(classify("Error P1000: password=secret-fixture-value phone=13912345678\nP3009 SQL contains private-fixture-text\nAPI startup aborted\n"), ["DATABASE_AUTH_FAILED", "MIGRATION_RETRIES_EXHAUSTED", "PREVIOUS_MIGRATION_FAILED"]);
});

test("未知错误不会回退输出日志正文", () => {
  assert.deepEqual(classify("unexpected private-fixture-data\n$(echo do-not-run)\n"), ["NO_CLASSIFIED_ERROR"]);
});
