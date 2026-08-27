import assert from "node:assert/strict";
import test from "node:test";

import { presignGetObject } from "./s3-presign";

test("预签名 GET 包含 SigV4 查询参数且指向对象键", () => {
  const signed = presignGetObject({
    endpoint: "http://127.0.0.1:9000",
    region: "us-east-1",
    bucket: "lumio",
    accessKey: "lumio",
    secretKey: "lumio-secret",
    storageKey: "products/a/traced.png",
    expiresSeconds: 600,
    now: new Date("2026-08-27T01:02:03.000Z"),
  });
  const url = new URL(signed.url);
  assert.equal(url.origin, "http://127.0.0.1:9000");
  assert.equal(url.pathname, "/lumio/products/a/traced.png");
  assert.equal(url.searchParams.get("X-Amz-Algorithm"), "AWS4-HMAC-SHA256");
  assert.equal(url.searchParams.get("X-Amz-SignedHeaders"), "host");
  assert.equal(url.searchParams.get("X-Amz-Signature")?.length, 64);
  assert.equal(signed.expiresAt.toISOString(), "2026-08-27T01:12:03.000Z");
});
