import { describe, expect, it } from "vitest";

import {
  CommerceStatus,
  CreateOrderInput,
  commerceSkus,
  diamondsForPack,
  findCommerceSku,
} from "./commerce-contract";

describe("commerce catalog", () => {
  it("keeps diamond packs and membership skus addressable", () => {
    expect(findCommerceSku("diamonds_30")?.kind).toBe("topup");
    expect(findCommerceSku("membership_annual")?.kind).toBe("membership");
    const pack = findCommerceSku("diamonds_30");
    expect(pack?.kind === "topup" && diamondsForPack(pack)).toBe(330);
    expect(commerceSkus.every((sku) => sku.appleProductId.startsWith("lumio."))).toBe(true);
  });

  it("rejects unknown channels and accepts a status with missing keys", () => {
    expect(CreateOrderInput.safeParse({ skuId: "diamonds_6", channel: "paypal" }).success).toBe(false);
    expect(
      CommerceStatus.safeParse({
        channels: [{ channel: "apple_iap", ready: false, missing: ["APPLE_IAP_KEY_ID"] }],
        storage: { ready: true, missing: [] },
        sms: { ready: false, missing: ["SMS_GATEWAY_TOKEN"] },
        oauth: {
          apple: { ready: false, missing: ["APPLE_CLIENT_ID"] },
          wechat: { ready: false, missing: ["WECHAT_APP_SECRET"] },
          qq: { ready: false, missing: ["QQ_APP_KEY"] },
        },
        devGrant: true,
      }).success,
    ).toBe(true);
  });
});
