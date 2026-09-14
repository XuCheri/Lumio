import "reflect-metadata";

import assert from "node:assert/strict";
import test from "node:test";

import {
  BadGatewayException,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";

import { SmsService } from "./sms.service";

const gatewayToken = "test-gateway-token-at-least-32-characters";

class FakeConfig {
  constructor(private readonly values: Record<string, string> = {}) {}

  get<T>(key: string): T | undefined {
    return this.values[key] as T | undefined;
  }
}

function service(values: Record<string, string>): SmsService {
  return new SmsService(new FakeConfig(values) as unknown as ConfigService);
}

test("非生产环境未配置网关时不发送并返回 devCode", async () => {
  const sms = service({ NODE_ENV: "development" });

  assert.deepEqual(await sms.send("13800138000", "654321", "login"), {
    sent: false,
    devCode: "654321",
  });
});

test("生产环境未完整配置短信网关时失败", async () => {
  const sms = service({
    NODE_ENV: "production",
    SMS_GATEWAY_URL: "https://sms.example.test/send",
  });

  await assert.rejects(
    sms.send("13800138000", "654321", "register"),
    ServiceUnavailableException,
  );
});

test("配置网关后用 Bearer token 发送场景化验证码", async () => {
  const originalFetch = globalThis.fetch;
  let capturedUrl = "";
  let capturedInit: RequestInit | undefined;
  globalThis.fetch = (async (
    input: string | URL | Request,
    init?: RequestInit,
  ) => {
    capturedUrl = String(input);
    capturedInit = init;
    return new Response(null, { status: 204 });
  }) as typeof fetch;

  try {
    const sms = service({
      NODE_ENV: "production",
      SMS_GATEWAY_URL: "https://sms.example.test/send",
      SMS_GATEWAY_TOKEN: gatewayToken,
    });

    assert.deepEqual(await sms.send("13800138000", "654321", "bind"), {
      sent: true,
    });
    assert.equal(capturedUrl, "https://sms.example.test/send");
    assert.equal(capturedInit?.method, "POST");
    assert.equal(
      (capturedInit?.headers as Record<string, string>).authorization,
      `Bearer ${gatewayToken}`,
    );
    assert.deepEqual(JSON.parse(String(capturedInit?.body)), {
      phone: "13800138000",
      code: "654321",
      scene: "bind",
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("短信网关非成功状态会转换为上游网关错误", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(null, { status: 503 })) as typeof fetch;

  try {
    const sms = service({
      NODE_ENV: "production",
      SMS_GATEWAY_URL: "https://sms.example.test/send",
      SMS_GATEWAY_TOKEN: gatewayToken,
    });

    await assert.rejects(
      sms.send("13800138000", "654321", "reset"),
      BadGatewayException,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
