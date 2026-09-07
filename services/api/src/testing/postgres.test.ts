import assert from "node:assert/strict";
import test from "node:test";

import { postgresIntegrationEnabled, requireTestDatabaseUrl } from "./postgres";

const databaseUrl = "postgresql://test:local-only@127.0.0.1:5432/lumio_test_ci";

test("数据库测试未启用时不读取开发库配置", () => {
  assert.equal(
    postgresIntegrationEnabled({
      DATABASE_URL: "postgresql://localhost/lumio",
    }),
    false,
  );
});

test("启用集成测试但缺少专用库时必须失败，不能跳过报绿", () => {
  assert.throws(
    () => postgresIntegrationEnabled({ RUN_PG_INTEGRATION: "1" }),
    /TEST_DATABASE_URL/,
  );
});

test("拒绝非专用库、非 PostgreSQL 和无效地址且不输出凭证", () => {
  for (const value of [
    undefined,
    "invalid",
    "https://localhost/lumio_test",
    "postgresql://test:secret@localhost/lumio",
  ]) {
    assert.throws(
      () => requireTestDatabaseUrl(value),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.equal(error.message.includes("secret"), false);
        return true;
      },
    );
  }
});

test("拒绝生产环境及测试库与实际连接不一致", () => {
  for (const env of [
    { NODE_ENV: "production", DATABASE_URL: databaseUrl },
    { NODE_ENV: "test", DATABASE_URL: "postgresql://localhost/lumio" },
  ]) {
    assert.throws(
      () =>
        postgresIntegrationEnabled({
          ...env,
          RUN_PG_INTEGRATION: "1",
          TEST_DATABASE_URL: databaseUrl,
        }),
      /test:integration/,
    );
  }
});

test("专用测试库及完整显式配置允许执行", () => {
  assert.equal(requireTestDatabaseUrl(databaseUrl), databaseUrl);
  assert.equal(
    postgresIntegrationEnabled({
      RUN_PG_INTEGRATION: "1",
      NODE_ENV: "test",
      DATABASE_URL: databaseUrl,
      TEST_DATABASE_URL: databaseUrl,
    }),
    true,
  );
});
