import assert from "node:assert/strict";
import test from "node:test";

import {
  CREDENTIAL_GROUPS,
  credentialMessage,
  isGroupReady,
  missingKeys,
} from "./credentials";

test("未填密钥时列出该渠道全部环境变量名", () => {
  const missing = missingKeys({}, CREDENTIAL_GROUPS.apple_iap);
  assert.deepEqual(missing, [...CREDENTIAL_GROUPS.apple_iap.keys]);
  assert.equal(isGroupReady({}, CREDENTIAL_GROUPS.apple_iap), false);
  assert.match(
    credentialMessage("Apple IAP", missing),
    /APPLE_IAP_KEY_ID/,
  );
});

test("填齐后该组就绪，空白字符串仍算缺失", () => {
  const env = {
    S3_ENDPOINT: "http://localhost:9000",
    S3_BUCKET: "lumio",
    S3_ACCESS_KEY: "lumio",
    S3_SECRET_KEY: "   ",
  };
  assert.deepEqual(missingKeys(env, CREDENTIAL_GROUPS.storage), ["S3_SECRET_KEY"]);
  env.S3_SECRET_KEY = "lumio-secret";
  assert.equal(isGroupReady(env, CREDENTIAL_GROUPS.storage), true);
});
