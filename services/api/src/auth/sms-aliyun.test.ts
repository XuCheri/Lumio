import "reflect-metadata";

import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { createRequire } from "node:module";
import net from "node:net";
import { Readable } from "node:stream";
import test, { type TestContext } from "node:test";
import tls from "node:tls";

import {
  BadGatewayException,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";

import { SmsDeliveryUncertainException, SmsService } from "./sms.service";

// Resolve the transport used by the installed SDK, not an application-level mock
// of sendSmsWithOptions. All request/model/signature/response code runs normally.
const httpx = createRequire(require.resolve("@darabonba/typescript"))(
  "httpx",
) as {
  request: (url: string, options: WireOptions) => Promise<Readable>;
};

type WireOptions = {
  method: string;
  headers: Record<string, string>;
  data?: unknown;
  readTimeout?: number;
  connectTimeout?: number;
  rejectUnauthorized?: boolean;
};
type WireRequest = { url: URL; options: WireOptions };
type Reply =
  | { status: number; json?: unknown; raw?: string }
  | { error: Error };

// Deliberately fake values. These are never real account credentials or numbers.
const accessKeyId = "TEST_ONLY_ACCESS_KEY_ID";
const accessKeySecret = "TEST_ONLY_ACCESS_KEY_SECRET";
const securityToken = "TEST_ONLY_STS_TOKEN";
const phone = "13800138000";
const code = "001237";
const signName = "光栖水野河北文化传媒";
const templateCode = "SMS_TEST123";
const fakeSensitiveDetails = [
  accessKeyId,
  accessKeySecret,
  securityToken,
  phone,
  code,
].join(" ");
const config = {
  NODE_ENV: "production",
  SMS_PROVIDER: "aliyun",
  SMS_TIMEOUT_MS: "2500",
  SMS_ALIYUN_ACCESS_KEY_ID: accessKeyId,
  SMS_ALIYUN_ACCESS_KEY_SECRET: accessKeySecret,
  SMS_ALIYUN_SIGN_NAME: signName,
  SMS_ALIYUN_TEMPLATE_CODE: templateCode,
  // Stale gateway settings must never be used as an automatic fallback.
  SMS_GATEWAY_URL: "https://gateway.example.test/send",
  SMS_GATEWAY_TOKEN: "test-gateway-token-at-least-32-characters",
};

function service(overrides: Record<string, string> = {}): SmsService {
  const values: Record<string, string> = { ...config, ...overrides };
  return new SmsService({ get: (key: string) => values[key] } as ConfigService);
}

function offlineTransport(t: TestContext, reply: Reply) {
  const requests: WireRequest[] = [];
  const logs: unknown[][] = [];
  let unexpectedNetworkCalls = 0;
  const blocked = () => {
    unexpectedNetworkCalls += 1;
    throw new Error("Network access is forbidden in this SMS test");
  };
  t.mock.method(globalThis, "fetch", blocked);
  t.mock.method(net, "connect", blocked);
  t.mock.method(net, "createConnection", blocked);
  t.mock.method(tls, "connect", blocked);
  t.mock.method(Logger.prototype, "warn", (...args: unknown[]) =>
    logs.push(args),
  );
  t.mock.method(httpx, "request", async (url: string, options: WireOptions) => {
    requests.push({ url: new URL(url), options });
    if ("error" in reply) throw reply.error;
    const contents = reply.raw ?? JSON.stringify(reply.json);
    return Object.assign(Readable.from([Buffer.from(contents ?? "")]), {
      statusCode: reply.status,
      statusMessage: "Test response",
      headers: { "content-type": "application/json" },
    });
  });
  t.after(() =>
    assert.equal(
      unexpectedNetworkCalls,
      0,
      "no real network or gateway fallback",
    ),
  );
  return { requests, logs };
}

function assertNoSecrets(value: unknown) {
  const rendered = JSON.stringify(value);
  for (const secret of [
    accessKeyId,
    accessKeySecret,
    securityToken,
    phone,
    code,
  ]) {
    assert.equal(
      rendered.includes(secret),
      false,
      "provider details must not reach callers or logs",
    );
  }
  assert.equal(
    rendered.includes("dysmsapi.aliyuncs.com"),
    false,
    "signed URLs must not escape",
  );
  assert.equal(rendered.includes("devCode"), false);
}

function assertSignature(request: WireRequest) {
  const { url, options } = request;
  const headers = Object.fromEntries(
    Object.entries(options.headers).map(([key, value]) => [
      key.toLowerCase(),
      value,
    ]),
  );
  const authorization = headers.authorization;
  assert.ok(authorization);
  const match =
    /^ACS3-HMAC-SHA256 Credential=([^,]+),SignedHeaders=([^,]+),Signature=([a-f0-9]{64})$/.exec(
      authorization,
    );
  assert.ok(match, "wire request has an ACS3 authorization signature");
  assert.equal(match[1], accessKeyId);
  const signedNames = match[2]!.split(";");
  assert.deepEqual(signedNames, [...signedNames].sort());
  assert.ok(signedNames.includes("host"));
  assert.ok(signedNames.includes("x-acs-action"));
  assert.ok(signedNames.includes("x-acs-version"));
  assert.ok(signedNames.includes("x-acs-content-sha256"));

  // Independently verify the HMAC from the observed wire request, without using
  // the SDK's signing helper. This catches wrong credentials and signed fields.
  const encode = (value: string) =>
    encodeURIComponent(value).replace(
      /[!'()*]/g,
      (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
    );
  const query = [...url.searchParams]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${encode(key)}=${encode(value)}`)
    .join("&");
  const canonicalHeaders = signedNames
    .map((name) => `${name}:${headers[name]!.trim()}\n`)
    .join("");
  const payloadHash = createHash("sha256").update("").digest("hex");
  assert.equal(headers["x-acs-content-sha256"], payloadHash);
  const canonical = [
    "POST",
    "/",
    query,
    canonicalHeaders,
    signedNames.join(";"),
    payloadHash,
  ].join("\n");
  const stringToSign = `ACS3-HMAC-SHA256\n${createHash("sha256").update(canonical).digest("hex")}`;
  const expected = createHmac("sha256", accessKeySecret)
    .update(stringToSign)
    .digest("hex");
  assert.equal(match[3], expected);
}

for (const environment of ["production", "development"]) {
  test(`阿里云真实 SDK ${environment} 请求签名、变量和响应映射正确且不暴露验证码`, async (t) => {
    const sts = environment === "development";
    const transport = offlineTransport(t, {
      status: 200,
      json: {
        Code: "OK",
        Message: "OK",
        BizId: "receipt-test-only",
        RequestId: "request-test-only",
      },
    });
    const result = await service({
      NODE_ENV: environment,
      SMS_ALIYUN_SECURITY_TOKEN: sts ? securityToken : "",
    }).send(phone, code, "login");
    assert.deepEqual(result, { sent: true });
    assertNoSecrets(result);
    assert.equal(transport.requests.length, 1);
    const request = transport.requests[0]!;
    assert.equal(request.url.protocol, "https:");
    assert.equal(request.url.host, "dysmsapi.aliyuncs.com");
    assert.equal(request.url.pathname, "/");
    assert.equal(request.options.method, "POST");
    const headers = Object.fromEntries(
      Object.entries(request.options.headers).map(([key, value]) => [
        key.toLowerCase(),
        value,
      ]),
    );
    assert.equal(headers.host, "dysmsapi.aliyuncs.com");
    assert.equal(headers["x-acs-action"], "SendSms");
    assert.equal(headers["x-acs-version"], "2017-05-25");
    assert.ok(headers["x-acs-date"]);
    assert.ok(headers["x-acs-signature-nonce"]);
    assert.equal(
      headers["x-acs-security-token"],
      sts ? securityToken : undefined,
    );
    assert.equal(request.options.rejectUnauthorized, true);
    assert.equal(request.options.connectTimeout, 2500);
    assert.equal(request.options.readTimeout, 2500);
    assert.equal(request.options.data, undefined);
    assert.deepEqual([...request.url.searchParams.keys()].sort(), [
      "PhoneNumbers",
      "SignName",
      "TemplateCode",
      "TemplateParam",
    ]);
    assert.equal(request.url.searchParams.get("PhoneNumbers"), phone);
    assert.equal(request.url.searchParams.get("SignName"), signName);
    assert.equal(request.url.searchParams.get("TemplateCode"), templateCode);
    assert.deepEqual(
      JSON.parse(request.url.searchParams.get("TemplateParam")!),
      { code: "001237" },
    );
    assertSignature(request);
    assert.equal(request.url.href.includes(securityToken), false);
    assert.equal(request.url.href.includes(accessKeySecret), false);
    assert.deepEqual(transport.logs, []);
  });
}

const uncertainReplyCases: {
  name: string;
  reply: Reply;
  environment?: string;
}[] = [
  { name: "HTTP 200 空对象", reply: { status: 200, json: {} } },
  { name: "HTTP 200 null", reply: { status: 200, json: null } },
  { name: "HTTP 200 空响应体", reply: { status: 200, raw: "" } },
  {
    name: "HTTP 200 非 JSON",
    reply: { status: 200, raw: `<html>${fakeSensitiveDetails}</html>` },
  },
  {
    name: "HTTP 200 非法 Code 类型",
    reply: { status: 200, json: { Code: { details: fakeSensitiveDetails } } },
  },
  { name: "HTTP 200 空 Code", reply: { status: 200, json: { Code: "" } } },
  { name: "HTTP 200 null Code", reply: { status: 200, json: { Code: null } } },
  { name: "HTTP 200 数组 Code", reply: { status: 200, json: { Code: [] } } },
  { name: "HTTP 302 即使带 OK", reply: { status: 302, json: { Code: "OK" } } },
  { name: "HTTP 204 即使带 OK", reply: { status: 204, json: { Code: "OK" } } },
  {
    name: "HTTP 503",
    reply: {
      status: 503,
      json: {
        Code: "InternalError",
        Message: fakeSensitiveDetails,
        RequestId: "request-test-only",
      },
    },
  },
  {
    name: "连接超时",
    reply: {
      error: Object.assign(new Error(fakeSensitiveDetails), {
        name: "ConnectTimeoutError",
        code: "ETIMEDOUT",
      }),
    },
  },
  {
    name: "读取超时",
    reply: {
      error: Object.assign(
        new Error(`https://dysmsapi.aliyuncs.com/?${fakeSensitiveDetails}`),
        { name: "ReadTimeoutError", code: "ETIMEDOUT" },
      ),
    },
  },
  {
    name: "development 实发读取超时",
    environment: "development",
    reply: {
      error: Object.assign(new Error(fakeSensitiveDetails), {
        name: "ReadTimeoutError",
        code: "ETIMEDOUT",
      }),
    },
  },
];

for (const { name, reply, environment = "production" } of uncertainReplyCases) {
  test(`阿里云 ${name} 保留发送不确定状态、仅尝试一次且无回退或泄露`, async (t) => {
    const transport = offlineTransport(t, reply);
    await assert.rejects(
      service({
        NODE_ENV: environment,
        SMS_ALIYUN_SECURITY_TOKEN: securityToken,
      }).send(phone, code, "reset"),
      (error: unknown) => {
        assert.ok(error instanceof SmsDeliveryUncertainException);
        assert.equal(error.getStatus(), 502);
        assertNoSecrets({
          message: error.message,
          response: error.getResponse(),
          cause: error.cause,
        });
        return true;
      },
    );
    assert.equal(
      transport.requests.length,
      1,
      "SDK must not retry the non-idempotent SendSms operation",
    );
    assertNoSecrets(transport.logs);
  });
}

for (const status of [200, 403, 429]) {
  test(`阿里云 HTTP ${status} 明确拒绝被转换为安全错误且不自动重试`, async (t) => {
    const transport = offlineTransport(t, {
      status,
      json: {
        Code: status === 200 ? "isv.BUSINESS_LIMIT_CONTROL" : "Forbidden.RAM",
        Message: fakeSensitiveDetails,
        RequestId: "request-test-only",
      },
    });
    await assert.rejects(
      service().send(phone, code, "register"),
      (error: unknown) => {
        assert.ok(error instanceof BadGatewayException);
        assert.equal(error instanceof SmsDeliveryUncertainException, false);
        assert.equal(error.getStatus(), 502);
        assertNoSecrets({
          message: error.message,
          response: error.getResponse(),
          cause: error.cause,
        });
        return true;
      },
    );
    assert.equal(transport.requests.length, 1);
    assertNoSecrets(transport.logs);
  });
}

test("阿里云异常业务 Code 不可注入日志或返回调用方", async (t) => {
  const transport = offlineTransport(t, {
    status: 200,
    json: {
      Code: `REJECTED\n${fakeSensitiveDetails}`,
      Message: fakeSensitiveDetails,
    },
  });
  await assert.rejects(
    service().send(phone, code, "bind"),
    (error: unknown) => {
      assert.ok(error instanceof BadGatewayException);
      assertNoSecrets(error.getResponse());
      return true;
    },
  );
  assert.equal(transport.requests.length, 1);
  assert.deepEqual(transport.logs, [["aliyun_sms_rejected"]]);
});

for (const [label, upstreamCode] of [
  ["凭据", accessKeySecret],
  ["验证码", code],
]) {
  test(`阿里云格式合法的上游 Code 也不可将${label}写入日志`, async (t) => {
    const transport = offlineTransport(t, {
      status: 200,
      json: { Code: upstreamCode, Message: fakeSensitiveDetails },
    });
    await assert.rejects(
      service().send(phone, code, "bind"),
      (error: unknown) => {
        assert.ok(error instanceof BadGatewayException);
        assertNoSecrets(error.getResponse());
        return true;
      },
    );
    assert.equal(transport.requests.length, 1);
    assertNoSecrets(transport.logs);
  });
}

for (const environment of ["production", "development"]) {
  test(`阿里云 ${environment} 配置不全直接失败，不使用旧网关也不返回 devCode`, async (t) => {
    const transport = offlineTransport(t, {
      status: 200,
      json: { Code: "OK" },
    });
    await assert.rejects(
      service({ NODE_ENV: environment, SMS_ALIYUN_ACCESS_KEY_SECRET: "" }).send(
        phone,
        code,
        "login",
      ),
      (error: unknown) => {
        assert.ok(error instanceof ServiceUnavailableException);
        assertNoSecrets(error.getResponse());
        return true;
      },
    );
    assert.equal(transport.requests.length, 0);
    assert.deepEqual(transport.logs, []);
  });
}
