import assert from "node:assert/strict";
import test from "node:test";

import {
  isolatedTestEnvironment,
  postgresIntegrationEnabled,
  requireTestDatabaseUrl,
} from "./postgres";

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

test("测试环境不继承本机支付、短信和存储凭证", () => {
  const env = isolatedTestEnvironment({
    TEST_DATABASE_URL: databaseUrl,
    DATABASE_URL: "postgresql://localhost/production",
    NODE_ENV: "production",
    SMS_PROVIDER: "aliyun",
    SMS_TIMEOUT_MS: "1000",
    SMS_GATEWAY_URL: "https://example.invalid/real-sms",
    SMS_GATEWAY_TOKEN: "simulated-live-secret",
    SMS_GATEWAY_TIMEOUT_MS: "2000",
    SMS_ALIYUN_ACCESS_KEY_ID: "simulated-live-id",
    SMS_ALIYUN_ACCESS_KEY_SECRET: "simulated-live-secret",
    SMS_ALIYUN_SIGN_NAME: "simulated-live-sign",
    SMS_ALIYUN_TEMPLATE_CODE: "simulated-live-template",
    SMS_ALIYUN_SECURITY_TOKEN: "simulated-live-token",
    APPLE_IAP_PRIVATE_KEY: "simulated-live-key",
    WECHATPAY_PRIVATE_KEY: "simulated-live-key",
    S3_ENDPOINT: "https://example.invalid/real-storage",
    S3_SECRET_KEY: "simulated-live-key",
  });
  assert.equal(env.DATABASE_URL, databaseUrl);
  assert.equal(env.NODE_ENV, "test");
  assert.equal(env.SMS_PROVIDER, "mock");
  for (const key of [
    "SMS_TIMEOUT_MS",
    "SMS_GATEWAY_URL",
    "SMS_GATEWAY_TOKEN",
    "SMS_GATEWAY_TIMEOUT_MS",
    "SMS_ALIYUN_ACCESS_KEY_ID",
    "SMS_ALIYUN_ACCESS_KEY_SECRET",
    "SMS_ALIYUN_SIGN_NAME",
    "SMS_ALIYUN_TEMPLATE_CODE",
    "SMS_ALIYUN_SECURITY_TOKEN",
  ])
    assert.equal(env[key], "", `${key} must not reach integration tests`);
  assert.equal(env.APPLE_IAP_PRIVATE_KEY, "");
  assert.equal(env.WECHATPAY_PRIVATE_KEY, "");
  assert.equal(env.S3_ENDPOINT, "http://127.0.0.1:9");
  assert.notEqual(env.S3_SECRET_KEY, "simulated-live-key");
  assert.ok(env.S3_ACCESS_KEY && env.S3_SECRET_KEY);
});
