import assert from "node:assert/strict";
import test from "node:test";
import {
  smsConfiguration,
  SmsConfigurationError,
  smsConfigurationStatus,
} from "./sms";
import { validateEnvironment } from "./env";

const aliyun = {
  SMS_PROVIDER: "aliyun",
  SMS_ALIYUN_ACCESS_KEY_ID: "test-id-only",
  SMS_ALIYUN_ACCESS_KEY_SECRET: "test-secret-only",
  SMS_ALIYUN_SIGN_NAME: "测试河北",
  SMS_ALIYUN_TEMPLATE_CODE: "SMS_123456",
};

test("only an unconfigured development environment defaults to mock; production never does", () => {
  assert.deepEqual(smsConfiguration({ NODE_ENV: "development" }), {
    provider: "mock",
  });
  assert.equal(smsConfigurationStatus({ NODE_ENV: "test" }).ready, false);
  for (const env of [
    { NODE_ENV: "production" },
    { NODE_ENV: "production", SMS_PROVIDER: "mock" },
    { ...aliyun, SMS_PROVIDER: "" },
    { SMS_PROVIDER: "misspelled" },
    { SMS_GATEWAY_URL: "http://localhost" },
  ])
    assert.throws(() => smsConfiguration(env), SmsConfigurationError);
});

test("production startup accepts Aliyun independently of the legacy gateway and rejects missing keys without values", () => {
  const env = {
    ...aliyun,
    NODE_ENV: "production",
    DATABASE_URL: "postgresql://localhost/lumio",
    JWT_ACCESS_SECRET: "a".repeat(32),
    JWT_REFRESH_SECRET: "b".repeat(32),
    OTP_SECRET: "c".repeat(32),
    CORS_ORIGINS: "https://example.test",
  };
  assert.doesNotThrow(() => validateEnvironment(env));
  assert.deepEqual(smsConfigurationStatus(env), { ready: true, missing: [] });
  for (const key of [
    "SMS_ALIYUN_ACCESS_KEY_ID",
    "SMS_ALIYUN_ACCESS_KEY_SECRET",
    "SMS_ALIYUN_SIGN_NAME",
    "SMS_ALIYUN_TEMPLATE_CODE",
  ])
    assert.throws(
      () => validateEnvironment({ ...env, [key]: " " }),
      (error: unknown) => {
        assert.ok(error instanceof SmsConfigurationError);
        assert.deepEqual(error.keys, [key]);
        assert.ok(!error.message.includes("test-secret-only"));
        return true;
      },
    );
  assert.equal(
    smsConfigurationStatus({ ...env, SMS_ALIYUN_TEMPLATE_CODE: "bad" }).ready,
    false,
  );
});

test("legacy gateway remains available and provider selection never falls back across channels", () => {
  const gateway = {
    SMS_GATEWAY_URL: "http://127.0.0.1:9/send",
    SMS_GATEWAY_TOKEN: "t".repeat(32),
    SMS_GATEWAY_TIMEOUT_MS: "7000",
  };
  const result = smsConfiguration({ ...gateway, NODE_ENV: "production" });
  assert.equal(result.provider, "gateway");
  if (result.provider === "gateway") assert.equal(result.timeoutMs, 7000);
  assert.throws(
    () => smsConfiguration({ ...gateway, SMS_PROVIDER: "aliyun" }),
    SmsConfigurationError,
  );
  assert.equal(smsConfiguration({ ...gateway, ...aliyun }).provider, "aliyun");
  assert.equal(
    smsConfiguration({ ...aliyun, SMS_PROVIDER: "mock" }).provider,
    "mock",
  );
  for (const url of [
    "ftp://host",
    "https://user:password@host",
    "https://host/#secret",
  ])
    assert.throws(() => smsConfiguration({ ...gateway, SMS_GATEWAY_URL: url }));
});

test("timeouts are bounded and the unified timeout takes precedence", () => {
  for (const value of ["0", "-1", "99", "30001", "Infinity", "abc", "500.5"])
    assert.throws(
      () => smsConfiguration({ ...aliyun, SMS_TIMEOUT_MS: value }),
      SmsConfigurationError,
    );
  const config = smsConfiguration({
    ...aliyun,
    SMS_TIMEOUT_MS: "1000",
    SMS_GATEWAY_TIMEOUT_MS: "bad",
  });
  assert.equal(config.provider, "aliyun");
  if (config.provider === "aliyun") assert.equal(config.timeoutMs, 1000);
});
