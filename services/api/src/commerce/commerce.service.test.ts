import assert from "node:assert/strict";
import test from "node:test";

import { ConfigService } from "@nestjs/config";
import { ServiceUnavailableException } from "@nestjs/common";

import { MembershipService } from "../membership/membership.service";
import { PrismaService } from "../prisma/prisma.service";
import { WalletService } from "../wallet/wallet.service";
import { CommerceService } from "./commerce.service";

function config(values: Record<string, string | undefined> = {}): ConfigService {
  return {
    get: (key: string) =>
      values[key] ?? (key === "NODE_ENV" ? "development" : undefined),
  } as ConfigService;
}

class FakePrisma {
  created: unknown;
  user = {
    findUnique: async () => ({ deletedAt: null }),
  };
  order = {
    create: async (args: { data: unknown }) => {
      this.created = args.data;
      return {
        id: "order-1",
        userId: "user-1",
        kind: "topup",
        skuId: "diamonds_30",
        amountCny: 30,
        status: "pending",
        payment: { channel: "apple_iap", externalId: null },
      };
    },
  };
}

test("商务状态列出未配置的认证密钥名且开发环境允许 dev-grant", () => {
  const service = new CommerceService(
    config(),
    {} as PrismaService,
    {} as WalletService,
    {} as MembershipService,
  );
  const status = service.status();
  assert.equal(status.devGrant, true);
  const apple = status.channels.find((row) => row.channel === "apple_iap");
  assert.equal(apple?.ready, false);
  assert.ok(apple?.missing.includes("APPLE_IAP_KEY_ID"));
  assert.ok(status.storage.missing.includes("S3_ACCESS_KEY"));
});

test("渠道密钥缺失时拒绝下单并指出环境变量", async () => {
  const service = new CommerceService(
    config(),
    new FakePrisma() as unknown as PrismaService,
    {} as WalletService,
    {} as MembershipService,
  );
  await assert.rejects(
    () => service.createOrder("user-1", "diamonds_30", "apple_iap"),
    (error: unknown) => {
      assert.ok(error instanceof ServiceUnavailableException);
      assert.match(String(error.message), /APPLE_IAP_ISSUER_ID/);
      return true;
    },
  );
});

test("密钥配齐后可以创建待支付订单", async () => {
  const fake = new FakePrisma();
  const service = new CommerceService(
    config({
      APPLE_IAP_BUNDLE_ID: "com.lumio.app",
      APPLE_IAP_ISSUER_ID: "issuer",
      APPLE_IAP_KEY_ID: "keyid",
      APPLE_IAP_PRIVATE_KEY: "pem",
    }),
    fake as unknown as PrismaService,
    {} as WalletService,
    {} as MembershipService,
  );
  const order = await service.createOrder("user-1", "diamonds_30", "apple_iap");
  assert.equal(order.orderId, "order-1");
  assert.equal(order.appleProductId, "lumio.diamonds.30");
  assert.equal(order.status, "pending");
});
