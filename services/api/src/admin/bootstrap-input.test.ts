import assert from "node:assert/strict";
import test from "node:test";
import { Readable } from "node:stream";
import { readBootstrapInput } from "./bootstrap-input";

const valid = {
  username: "owner-test",
  password: "SyntheticPassword2026!",
  displayName: " 平台所有者 ",
};
test("初始化凭证可分段输入，保留密码并规范名称", async () => {
  const buffer = Buffer.from(JSON.stringify(valid));
  const result = await readBootstrapInput(
    Readable.from([
      buffer.subarray(0, 13),
      buffer.subarray(13, 80),
      buffer.subarray(80),
    ]),
  );
  assert.equal(result.input.password, valid.password);
  assert.equal(result.displayName, "平台所有者");
});
test("初始化拒绝超大输入、非法 JSON、越权字段和无效名称", async () => {
  for (const raw of [
    "x".repeat(4097),
    "{",
    "null",
    "[]",
    JSON.stringify({ ...valid, role: "viewer" }),
    JSON.stringify({ ...valid, displayName: 123 }),
    JSON.stringify({ ...valid, displayName: "x".repeat(65) }),
    JSON.stringify({ ...valid, password: "short" }),
  ])
    await assert.rejects(readBootstrapInput(Readable.from([raw])));
});
