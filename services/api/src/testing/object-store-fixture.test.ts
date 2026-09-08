import assert from "node:assert/strict";
import test from "node:test";
import { initializeTestBucket } from "./object-store-fixture";

test("MinIO 健康后未初始化只限时重试建桶，权限错误和超时必须失败", async () => {
  const initializing = Object.assign(new Error("synthetic initialization"), {
    name: "XMinioServerNotInitialized",
  });
  let attempts = 0;
  await initializeTestBucket(async () => {
    if (++attempts === 1) throw initializing;
  });
  assert.equal(attempts, 2);
  const denied = Object.assign(new Error("synthetic denied"), {
    name: "AccessDenied",
  });
  attempts = 0;
  await assert.rejects(
    initializeTestBucket(async () => {
      attempts++;
      throw denied;
    }),
    (error) => error === denied,
  );
  assert.equal(attempts, 1);
  attempts = 0;
  await assert.rejects(
    initializeTestBucket(async () => {
      attempts++;
      throw initializing;
    }, 0),
    (error) => error === initializing,
  );
  assert.equal(attempts, 1);
});
