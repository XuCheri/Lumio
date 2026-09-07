import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import { isolatedTestEnvironment } from "../testing/postgres";

function integrationFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory()
      ? integrationFiles(path)
      : entry.name.endsWith(".integration.test.ts")
        ? [path]
        : [];
  });
}

function main(): void {
  const env = isolatedTestEnvironment();
  const apiRoot = resolve(__dirname, "../..");
  const sourceRoot = join(apiRoot, "src");
  const files = integrationFiles(sourceRoot)
    .sort()
    .map((file) =>
      join(apiRoot, "dist", relative(sourceRoot, file).replace(/\.ts$/, ".js")),
    );
  if (files.length === 0)
    throw new Error("没有找到 PostgreSQL 集成测试，拒绝空跑");

  const run = (args: string[]) => {
    const result = spawnSync(process.execPath, args, {
      cwd: apiRoot,
      env,
      stdio: "inherit",
      timeout: 5 * 60_000,
    });
    if (result.error)
      throw new Error(`测试子进程未完成：${result.error.message}`);
    if (result.status !== 0) {
      throw new Error(
        `测试步骤失败（退出码 ${result.status ?? result.signal}）`,
      );
    }
  };

  const reportDir = join(apiRoot, "test-results");
  const report = join(reportDir, "postgres.xml");
  mkdirSync(reportDir, { recursive: true });
  rmSync(report, { force: true });
  run([require.resolve("prisma/build/index.js"), "migrate", "deploy"]);
  run([
    require.resolve("prisma/build/index.js"),
    "migrate",
    "diff",
    "--from-url",
    env.DATABASE_URL!,
    "--to-schema-datamodel",
    join(apiRoot, "prisma/schema.prisma"),
    "--exit-code",
  ]);
  run([
    "--test",
    "--test-concurrency=1",
    "--test-timeout=60000",
    "--test-reporter=spec",
    "--test-reporter-destination=stdout",
    "--test-reporter=junit",
    `--test-reporter-destination=${report}`,
    ...files,
  ]);
  const xml = readFileSync(report, "utf8");
  if (!/<testcase\b/.test(xml) || /<skipped\b|skipped="[1-9]\d*"/.test(xml)) {
    throw new Error("集成测试报告为空或存在跳过用例，门禁失败");
  }
  console.log(
    `PostgreSQL 集成测试完成：${files.length} 个文件，无跳过；报告 test-results/postgres.xml`,
  );
}

try {
  main();
} catch (error) {
  console.error(
    error instanceof Error ? error.message : "PostgreSQL 集成测试失败",
  );
  process.exitCode = 1;
}
