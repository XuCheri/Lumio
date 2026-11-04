import assert from "node:assert/strict";
import test from "node:test";

import { validateEnvironment } from "./env";

const SECRET_A = "a".repeat(32);
const SECRET_B = "b".repeat(32);
const SECRET_C = "c".repeat(32);

test("proxy trust defaults off and only permits a bounded one-hop deployment", () => {
  assert.equal(validateEnvironment({}).TRUST_PROXY_HOPS, "0");
  assert.equal(
    validateEnvironment({ TRUST_PROXY_HOPS: "1" }).TRUST_PROXY_HOPS,
    "1",
  );
  for (const value of ["true", "-1", "2", "0.5", "all"]) {
    assert.throws(
      () => validateEnvironment({ TRUST_PROXY_HOPS: value }),
      /TRUST_PROXY_HOPS/,
    );
  }
});

test("development receives safe, distinct local defaults", () => {
  const env = validateEnvironment({ NODE_ENV: "development" });

  assert.ok(String(env.JWT_ACCESS_SECRET).length >= 32);
  assert.ok(String(env.JWT_REFRESH_SECRET).length >= 32);
  assert.ok(String(env.OTP_SECRET).length >= 32);
  assert.notEqual(env.JWT_ACCESS_SECRET, env.JWT_REFRESH_SECRET);
});

test("production rejects missing infrastructure and weak secrets", () => {
  assert.throws(
    () => validateEnvironment({ NODE_ENV: "production" }),
    /JWT_ACCESS_SECRET/,
  );
  assert.throws(
    () =>
      validateEnvironment({
        NODE_ENV: "production",
        JWT_ACCESS_SECRET: "short",
        JWT_REFRESH_SECRET: SECRET_B,
        OTP_SECRET: SECRET_C,
      }),
    /JWT_ACCESS_SECRET/,
  );
});

test("production accepts complete, distinct secrets and service URLs", () => {
  const env = validateEnvironment({
    NODE_ENV: "production",
    DATABASE_URL: "postgresql://lumio:secret@db:5432/lumio",
    JWT_ACCESS_SECRET: SECRET_A,
    JWT_REFRESH_SECRET: SECRET_B,
    OTP_SECRET: SECRET_C,
    SMS_GATEWAY_URL: "https://sms.example.com/send",
    SMS_GATEWAY_TOKEN: "d".repeat(32),
    CORS_ORIGINS: "https://app.lumio.example",
  });

  assert.equal(env.PORT, "3001");
});

test("access and refresh secrets cannot be identical", () => {
  assert.throws(
    () =>
      validateEnvironment({
        NODE_ENV: "development",
        JWT_ACCESS_SECRET: SECRET_A,
        JWT_REFRESH_SECRET: SECRET_A,
        OTP_SECRET: SECRET_C,
      }),
    /必须不同/,
  );
});
