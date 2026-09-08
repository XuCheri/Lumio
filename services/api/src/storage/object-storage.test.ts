import assert from "node:assert/strict";
import test from "node:test";
import {
  signObject,
  unsignedObjectUrl,
  type ObjectConfig,
} from "./object-storage";

test("SDK 签名覆盖 MinIO 路径、OSS 虚拟主机及绑定域名，保留对象键与期限", async () => {
  const base: ObjectConfig = {
    endpoint: "http://127.0.0.1:9000",
    bucket: "lumio-test",
    region: "us-east-1",
    accessKey: "test-access",
    secretKey: "test-only-secret",
    style: "path",
  };
  const now = new Date("2026-09-09T01:02:03Z");
  for (const [style, endpoint, host, path] of [
    ["path", base.endpoint, "127.0.0.1:9000", "/lumio-test/测试/a b.png"],
    [
      "virtual",
      "https://s3.oss-cn-shenzhen.aliyuncs.com",
      "lumio-test.s3.oss-cn-shenzhen.aliyuncs.com",
      "/测试/a b.png",
    ],
    [
      "cname",
      "https://files.example.test",
      "files.example.test",
      "/测试/a b.png",
    ],
  ] as const) {
    const config = { ...base, style, endpoint };
    const signed = await signObject(config, "测试/a b.png", 60, now);
    const url = new URL(signed.url);
    assert.equal(url.host, host);
    assert.equal(decodeURIComponent(url.pathname), path);
    assert.equal(url.searchParams.get("X-Amz-Date"), "20260909T010203Z");
    assert.equal(url.searchParams.get("X-Amz-Expires"), "60");
    assert.equal(url.searchParams.get("X-Amz-Signature")?.length, 64);
    assert.equal(signed.expiresAt.toISOString(), "2026-09-09T01:03:03.000Z");
    const unsigned = new URL(unsignedObjectUrl(config, "测试/a b.png"));
    assert.equal(unsigned.host, host);
    assert.equal(decodeURIComponent(unsigned.pathname), path);
  }
});
