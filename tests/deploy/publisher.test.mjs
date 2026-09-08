import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("H5 暂存、校验、发布、HTTP 故障与持久恢复；磁盘和镜像保留保护", {timeout: 120000}, () => {
  const result = spawnSync("python3", ["-B", "tests/deploy/publisher_test.py"], {encoding: "utf8", timeout: 110000, maxBuffer: 4 * 1024 * 1024});
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

test("真实 Expo 静态导出可打包，包含路由元数据和 pnpm 指纹资源", () => {
  const directory = mkdtempSync(join(tmpdir(), "lumio-export-package-"));
  try {
    const source = join(directory, "source");
    cpSync("apps/mobile/dist", source, { recursive: true });
    const revision = "a".repeat(40);
    writeFileSync(join(source, "deploy-version.txt"), revision + "\n");
    const result = spawnSync("python3", ["-B", "deploy/scripts/publish-h5.py", "pack", source, revision, join(directory, "artifact.tgz")], {encoding: "utf8", timeout: 30000});
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.ok(JSON.parse(result.stdout).files > 10);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
