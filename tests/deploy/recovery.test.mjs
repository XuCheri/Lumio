import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

function recover(t, scenario, mode = "apply") {
  const directory = mkdtempSync(join(tmpdir(), "lumio-recovery-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const calls = join(directory, "calls");
  copyFileSync("deploy/scripts/diagnose-api.sh", join(directory, "diagnose-api.sh"));
  copyFileSync("services/api/prisma/legacy/v1-to-init.sql", join(directory, "v1-to-init.sql"));
  writeFileSync(join(directory, "docker"), `#!/bin/sh
printf '%s\\n' "$*" >> "$RECOVERY_CALLS"
case "$*" in
  *ON_ERROR_STOP=1*) if [ "$RECOVERY_SCENARIO" = conversion-failed ]; then echo LEGACY_PASSWORD_IDENTITIES_REQUIRE_REVIEW >&2; exit 1; fi ;;
  *RECOVERY_DB=*) if [ "$RECOVERY_SCENARIO" = rehearsal-failed ]; then echo 'P3018 private-fixture-value' >&2; exit 1; fi ;;
  *"migrate diff"*) if [ "$RECOVERY_SCENARIO" = schema-diff ]; then echo 'P1000 private-fixture-value' >&2; exit 2; fi ;;
  *to_regclass*) if [ "$RECOVERY_SCENARIO" = history ]; then echo t; else echo f; fi ;;
  *"SELECT count(*)"*) echo 2 ;;
  *pg_dump*) echo synthetic-backup; [ "$RECOVERY_SCENARIO" != backup-failed ] || exit 1 ;;
  *pg_restore*) [ "$RECOVERY_SCENARIO" != invalid-backup ] || exit 1 ;;
  *"migrate deploy"*) if [ "$RECOVERY_SCENARIO" = migration-failed ]; then echo 'P3018 private-fixture-value' >&2; exit 1; fi ;;
esac
exit 0
`, { mode: 0o700 });
  const result = spawnSync("bash", [resolve("deploy/scripts/recover-legacy-baseline.sh"), directory, mode], {
    env: { ...process.env, PATH: `${directory}:${process.env.PATH}`, RECOVERY_CALLS: calls,
      RECOVERY_SCENARIO: scenario, LUMIO_BASELINE_BACKUP_DIR: join(directory, "backups") },
    encoding: "utf8", timeout: 10_000,
  });
  assert.doesNotMatch(result.stdout + result.stderr, /private-fixture-value|synthetic-backup/);
  assert.ok(existsSync(calls), result.error?.message ?? result.stdout + result.stderr);
  return { ...result, calls: readFileSync(calls, "utf8") };
}

test("旧库预检只读，不停止应用、不写迁移历史", (t) => {
  const result = recover(t, "valid", "check");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /EMPTY_MIGRATION_HISTORY_VERIFIED/);
  assert.doesNotMatch(result.calls, /pg_dump|stop api|migrate resolve|migrate deploy|up -d/);
});

for (const [scenario, code] of [
  ["schema-diff", "INITIAL_SCHEMA_NOT_VERIFIED"],
  ["history", "MIGRATION_HISTORY_ALREADY_PRESENT"],
  ["backup-failed", "BACKUP_FAILED"],
  ["invalid-backup", "BACKUP_ARCHIVE_INVALID"],
]) {
  test(`旧库恢复遇到 ${scenario} 立即停止，绝不改库或停止应用`, (t) => {
    const result = recover(t, scenario);
    assert.equal(result.status, 1);
    assert.ok(result.stdout.includes(code));
    assert.doesNotMatch(result.calls, /stop api|migrate resolve|migrate deploy|up -d/);
  });
}

test("迁移失败时不启动 API，且只输出固定错误类别", (t) => {
  const result = recover(t, "migration-failed");
  assert.equal(result.status, 1);
  assert.match(result.stdout, /FORWARD_MIGRATION_FAILED/);
  assert.match(result.stdout, /MIGRATION_APPLY_FAILED/);
  assert.doesNotMatch(result.calls, /up -d/);
});

test("真实备份的迁移演练失败时清理临时库，不停止或改动原库", (t) => {
  const result = recover(t, "rehearsal-failed");
  assert.equal(result.status, 1);
  assert.match(result.stdout, /REHEARSAL_MIGRATION_FAILED/);
  assert.match(result.calls, /dropdb -U lumio --if-exists lumio_baseline_/);
  assert.doesNotMatch(result.calls, /stop api|--entrypoint pnpm api exec prisma migrate resolve|up -d/);
});

test("旧身份语义无法安全转换时演练拒绝，不修改原库", (t) => {
  const result = recover(t, "conversion-failed");
  assert.equal(result.status, 1);
  assert.match(result.stdout, /LEGACY_PASSWORD_IDENTITIES_REQUIRE_REVIEW/);
  assert.match(result.calls, /dropdb -U lumio --if-exists lumio_baseline_/);
  assert.doesNotMatch(result.calls, /stop api|migrate resolve|up -d/);
});

test("备份验证后只登记首份基线，迁移和模型验证成功才启动 API", (t) => {
  const result = recover(t, "valid");
  assert.equal(result.status, 0, result.stderr);
  const commands = result.calls.split("\n").filter(Boolean);
  const phases = ["pg_dump", "pg_restore", "createdb", "pg_restore -U", "ON_ERROR_STOP=1", "RECOVERY_DB=", "dropdb -U", "stop api", "ON_ERROR_STOP=1", "--entrypoint pnpm api exec prisma migrate resolve --applied 20260818000000_init", "--entrypoint pnpm api exec prisma migrate deploy", "--entrypoint pnpm api exec prisma migrate diff", "up -d --no-build --wait"];
  let previous = -1;
  for (const phase of phases) {
    const index = commands.findIndex((command, index) => index > previous && command.includes(phase));
    assert.ok(index > previous, phase);
    previous = index;
  }
  assert.match(result.stdout, /API_RECOVERED_HEALTHY/);
});
