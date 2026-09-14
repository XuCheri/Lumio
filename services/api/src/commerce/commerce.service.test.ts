import assert from "node:assert/strict";
import test from "node:test";
import { generateKeyPairSync } from "node:crypto";
import { AlipayService } from "./alipay.service";
import { AppleIapService } from "./apple-iap.service";

import { ConfigService } from "@nestjs/config";
import { ServiceUnavailableException } from "@nestjs/common";

import { MembershipService } from "../membership/membership.service";
import { PrismaService } from "../prisma/prisma.service";
import { WalletService } from "../wallet/wallet.service";
import { CommerceService } from "./commerce.service";

function config(
  values: Record<string, string | undefined> = {},
): ConfigService {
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
        createdAt: new Date(),
        payment: {
          channel: "apple_iap",
          externalId: null,
          appAccountToken: (
            args.data as { payment: { create: { appAccountToken: string } } }
          ).payment.create.appAccountToken,
        },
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
    new AppleIapService(config()),
    new AlipayService(config()),
  );
  const status = service.status();
  assert.equal(status.devGrant, true);
  const apple = status.channels.find((row) => row.channel === "apple_iap");
  assert.equal(apple?.ready, false);
  assert.ok(apple?.missing.includes("APPLE_IAP_KEY_ID"));
  assert.ok(status.storage.missing.includes("S3_ACCESS_KEY"));
});

test("商务状态检查选定的短信通道，mock不代表生产短信就绪", () => {
  const values = {
    SMS_PROVIDER: "aliyun",
    SMS_ALIYUN_ACCESS_KEY_ID: "test-id",
    SMS_ALIYUN_ACCESS_KEY_SECRET: "test-secret",
    SMS_ALIYUN_SIGN_NAME: "测试河北",
    SMS_ALIYUN_TEMPLATE_CODE: "SMS_123456",
  };
  const status = (overrides: Record<string, string>) => {
    const settings = config({ ...values, ...overrides });
    return new CommerceService(
      settings,
      {} as PrismaService,
      {} as WalletService,
      {} as MembershipService,
      new AppleIapService(settings),
      new AlipayService(settings),
    ).status().sms;
  };
  assert.deepEqual(status({}), { ready: true, missing: [] });
  assert.deepEqual(status({ SMS_ALIYUN_SIGN_NAME: "" }), {
    ready: false,
    missing: ["SMS_ALIYUN_SIGN_NAME"],
  });
  assert.equal(status({ SMS_PROVIDER: "mock" }).ready, false);
  assert.ok(
    !JSON.stringify(status({ SMS_ALIYUN_TEMPLATE_CODE: "bad" })).includes(
      "test-secret",
    ),
  );
});

test("渠道密钥缺失时拒绝下单并指出环境变量", async () => {
  const service = new CommerceService(
    config(),
    new FakePrisma() as unknown as PrismaService,
    {} as WalletService,
    {} as MembershipService,
    new AppleIapService(config()),
    new AlipayService(config()),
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

test("有效配置下新 Apple 订单获得不同的服务端 UUID 购买绑定", async () => {
  const fake = new FakePrisma();
  const { privateKey } = generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
  });
  const values = config({
    APPLE_IAP_BUNDLE_ID: "com.lumio.app",
    APPLE_IAP_ISSUER_ID: "issuer",
    APPLE_IAP_KEY_ID: "keyid",
    APPLE_IAP_ENVIRONMENT: "sandbox",
    APPLE_IAP_PRIVATE_KEY: privateKey
      .export({ type: "pkcs8", format: "pem" })
      .toString(),
  });
  const service = new CommerceService(
    values,
    fake as unknown as PrismaService,
    {} as WalletService,
    {} as MembershipService,
    new AppleIapService(values),
    new AlipayService(values),
  );
  const order = await service.createOrder("user-1", "diamonds_30", "apple_iap");
  const next = await service.createOrder("user-1", "diamonds_30", "apple_iap");
  assert.equal(order.orderId, "order-1");
  assert.equal(order.appleProductId, "lumio.diamonds.30");
  assert.equal(order.status, "pending");
  assert.match(order.appAccountToken!, /^[0-9a-f-]{36}$/);
  assert.notEqual(order.appAccountToken, next.appAccountToken);
});
