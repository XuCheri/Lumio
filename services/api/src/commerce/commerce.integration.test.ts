import "reflect-metadata";

import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { BadRequestException, ConflictException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient, type OrderStatus } from "@prisma/client";
import { findCommerceSku, type PaymentChannel } from "@lumio/shared";

import { configureHttp } from "../http";
import { MembershipService } from "../membership/membership.service";
import { postgresIntegrationEnabled } from "../testing/postgres";
import { WalletService } from "../wallet/wallet.service";
import { CommerceService } from "./commerce.service";

test(
  "PostgreSQL + HTTP: 支付履约的并发、回滚、重试与用户隔离",
  {
    skip: !postgresIntegrationEnabled(),
  },
  async (t) => {
    const { AppModule } = await import("../app.module");
    const app = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    const prisma = new PrismaClient();
    const users: string[] = [];
    t.after(async () => {
      try {
        await app.close();
        await prisma.ledgerEntry.deleteMany({
          where: { userId: { in: users } },
        });
        await prisma.order.deleteMany({ where: { userId: { in: users } } });
        await prisma.user.deleteMany({ where: { id: { in: users } } });
      } finally {
        await prisma.$disconnect();
      }
    });
    configureHttp(app);
    await app.listen(0, "127.0.0.1");
    const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api`;
    const commerce = app.get(CommerceService);
    const wallet = app.get(WalletService);
    const membership = app.get(MembershipService);
    const config = app.get(ConfigService);
    const jwt = app.get(JwtService);
    const user = async () => {
      const row = await prisma.user.create({
        data: { nickname: `commerce-test-${randomUUID()}` },
      });
      users.push(row.id);
      return row.id;
    };
    const order = async (
      userId: string,
      skuId = "diamonds_30",
      channel: PaymentChannel = "apple_iap",
      status: OrderStatus = "pending",
    ) => {
      const sku = findCommerceSku(skuId)!;
      return prisma.order.create({
        data: {
          userId,
          skuId,
          kind: sku.kind,
          amountCny: sku.amountCny,
          status,
          payment: { create: { channel } },
        },
        include: { payment: true },
      });
    };
    const receipt = () => `test-${randomUUID()}`;
    const load = (id: string) =>
      prisma.order.findUniqueOrThrow({
        where: { id },
        include: { payment: true },
      });
    const balance = (userId: string) =>
      prisma.wallet.findUnique({ where: { userId } });
    const fulfill = (
      row: Awaited<ReturnType<typeof order>>,
      externalId = receipt(),
    ) => commerce.fulfill(row, externalId, { source: "isolated-test" });

    await t.test("同订单十次并发确认和陈旧快照重试只到账一次", async () => {
      const userId = await user();
      const row = await order(userId);
      const externalId = receipt();
      const results = await Promise.all(
        Array.from({ length: 10 }, () => fulfill(row, externalId)),
      );
      assert.ok(results.every((result) => result.status === "fulfilled"));
      const committed = await load(row.id);
      await fulfill(row, externalId);
      assert.deepEqual(await load(row.id), committed);
      assert.equal((await balance(userId))?.diamonds, 330);
      const entries = await prisma.ledgerEntry.findMany({ where: { userId } });
      assert.equal(entries.length, 1);
      assert.equal(entries[0]?.balanceDiamonds, 330);
      assert.equal(entries[0]?.referenceId, row.id);
      assert.equal(committed.payment?.externalId, externalId);
      assert.ok(committed.paidAt);
      await assert.rejects(fulfill(row), ConflictException);
    });

    await t.test(
      "入账后注入故障，订单、交易、余额和账本全部回滚，重试可恢复",
      async () => {
        const userId = await user();
        const row = await order(userId);
        const externalId = receipt();
        const original = wallet.creditDiamonds.bind(wallet);
        const failure = t.mock.method(
          wallet,
          "creditDiamonds",
          async (...args: Parameters<typeof original>) => {
            await original(...args);
            throw new Error("test: failure after ledger write");
          },
        );
        try {
          await assert.rejects(
            fulfill(row, externalId),
            /failure after ledger/,
          );
        } finally {
          failure.mock.restore();
        }
        assert.deepEqual(await load(row.id), row);
        assert.equal(await balance(userId), null);
        assert.equal(await prisma.ledgerEntry.count({ where: { userId } }), 0);
        assert.equal((await fulfill(row, externalId)).status, "fulfilled");
        assert.equal((await balance(userId))?.diamonds, 330);
      },
    );

    await t.test(
      "会员已延长但赠钻失败时一起回滚，重试和并发重放不重复延长",
      async () => {
        const userId = await user();
        const row = await order(userId, "membership_monthly");
        const sku = findCommerceSku(row.skuId)!;
        assert.equal(sku.kind, "membership");
        if (sku.kind !== "membership") throw new Error("fixture");
        assert.ok(sku.bonusDiamonds > 0);
        const originalExpiry = new Date("2099-01-01T00:00:00Z");
        const prior = await prisma.membership.create({
          data: {
            userId,
            tier: "monthly",
            expiresAt: originalExpiry,
            dailyUsed: 2,
            dailyDate: "2099-01-01",
          },
        });
        const externalId = receipt();
        const original = wallet.creditDiamonds.bind(wallet);
        const failure = t.mock.method(
          wallet,
          "creditDiamonds",
          async (...args: Parameters<typeof original>) => {
            await original(...args);
            throw new Error("test: bonus failure");
          },
        );
        try {
          await assert.rejects(fulfill(row, externalId), /bonus failure/);
        } finally {
          failure.mock.restore();
        }
        assert.deepEqual(await load(row.id), row);
        assert.deepEqual(
          await prisma.membership.findUnique({ where: { userId } }),
          prior,
        );
        assert.equal(await balance(userId), null);
        await Promise.all(
          Array.from({ length: 5 }, () => fulfill(row, externalId)),
        );
        const next = await prisma.membership.findUniqueOrThrow({
          where: { userId },
        });
        assert.equal(
          next.expiresAt?.getTime(),
          originalExpiry.getTime() + sku.durationDays * 86_400_000,
        );
        assert.equal(next.dailyUsed, 2);
        assert.equal((await balance(userId))?.diamonds, sku.bonusDiamonds);
        assert.equal(await prisma.ledgerEntry.count({ where: { userId } }), 1);
      },
    );

    await t.test(
      "同一用户两笔会员订单并发成功，时长和赠钻均累计两次",
      async () => {
        const userId = await user();
        const initial = new Date("2099-01-01T00:00:00Z");
        await prisma.membership.create({
          data: { userId, tier: "monthly", expiresAt: initial },
        });
        const rows = await Promise.all([
          order(userId, "membership_monthly"),
          order(userId, "membership_monthly"),
        ]);
        await Promise.all(rows.map((row) => fulfill(row)));
        const sku = findCommerceSku("membership_monthly")!;
        if (sku.kind !== "membership") throw new Error("fixture");
        assert.equal(
          (
            await prisma.membership.findUniqueOrThrow({ where: { userId } })
          ).expiresAt?.getTime(),
          initial.getTime() + 2 * sku.durationDays * 86_400_000,
        );
        assert.equal((await balance(userId))?.diamonds, 2 * sku.bonusDiamonds);
        assert.equal(await prisma.ledgerEntry.count({ where: { userId } }), 2);
      },
    );

    await t.test(
      "同渠道同交易号跨账号并发只能绑定一笔订单，失败方无权益",
      async () => {
        const ids = await Promise.all([user(), user()]);
        const rows = await Promise.all(ids.map((id) => order(id)));
        const externalId = receipt();
        const results = await Promise.allSettled(
          rows.map((row) => fulfill(row, externalId)),
        );
        assert.equal(
          results.filter((result) => result.status === "fulfilled").length,
          1,
        );
        const rejection = results.find(
          (result) => result.status === "rejected",
        );
        assert.ok(
          rejection?.status === "rejected" &&
            rejection.reason instanceof ConflictException,
        );
        for (const row of rows) {
          const saved = await load(row.id);
          if (saved.status === "fulfilled")
            assert.equal((await balance(row.userId))?.diamonds, 330);
          else {
            assert.deepEqual(saved, row);
            assert.equal(await balance(row.userId), null);
          }
        }
        assert.equal(
          await prisma.payment.count({
            where: { channel: "apple_iap", externalId },
          }),
          1,
        );
        assert.equal(
          await prisma.ledgerEntry.count({ where: { userId: { in: ids } } }),
          1,
        );
      },
    );

    await t.test("不同渠道的交易号独立；待支付订单可以有空交易号", async () => {
      const userId = await user();
      const rows = await Promise.all([
        order(userId),
        order(userId, "diamonds_30", "alipay"),
      ]);
      assert.ok(rows.every((row) => row.payment?.externalId === null));
      const externalId = receipt();
      await Promise.all(rows.map((row) => fulfill(row, externalId)));
      assert.equal((await balance(userId))?.diamonds, 660);
      assert.equal(await prisma.payment.count({ where: { externalId } }), 2);
    });

    await t.test(
      "已支付未履约订单可恢复；取消、退款及失败状态不会被陈旧快照重新履约",
      async () => {
        const userId = await user();
        const paid = await order(userId, "diamonds_6", "apple_iap", "paid");
        const paidAt = new Date("2026-09-01T00:00:00Z");
        await prisma.order.update({ where: { id: paid.id }, data: { paidAt } });
        await fulfill(paid);
        assert.deepEqual((await load(paid.id)).paidAt, paidAt);
        for (const status of [
          "cancelled",
          "refunding",
          "refunded",
          "failed",
        ] as const) {
          const row = await order(userId);
          await prisma.order.update({
            where: { id: row.id },
            data: { status },
          });
          await assert.rejects(fulfill(row), ConflictException);
          assert.equal((await load(row.id)).status, status);
          assert.equal((await load(row.id)).payment?.externalId, null);
        }
        assert.equal((await balance(userId))?.diamonds, 60);
      },
    );

    await t.test(
      "数据库里的商品金额和渠道优先于旧快照；非法交易号不产生写入",
      async () => {
        const userId = await user();
        const row = await order(userId);
        await prisma.order.update({
          where: { id: row.id },
          data: { amountCny: 1 },
        });
        await assert.rejects(fulfill(row), ConflictException);
        await assert.rejects(fulfill(row, "  "), BadRequestException);
        await prisma.order.update({
          where: { id: row.id },
          data: { skuId: "diamonds_6", amountCny: 6 },
        });
        await assert.rejects(fulfill(row), ConflictException);
        await prisma.order.update({
          where: { id: row.id },
          data: { skuId: "diamonds_30", amountCny: 30 },
        });
        await prisma.payment.update({
          where: { orderId: row.id },
          data: { channel: "alipay" },
        });
        await assert.rejects(fulfill(row), ConflictException);
        assert.equal(await balance(userId), null);
      },
    );

    await t.test(
      "无钱包时同幂等键并发入账不会报错或重复记账；会员直接并发续期不丢时长",
      async () => {
        const userId = await user();
        const key = receipt();
        await Promise.all(
          Array.from({ length: 6 }, () =>
            wallet.creditDiamonds(userId, 20, "test", "test_credit", key),
          ),
        );
        assert.equal((await balance(userId))?.diamonds, 20);
        await assert.rejects(
          wallet.creditDiamonds(userId, 40, "test", "test_credit", key),
          ConflictException,
        );
        assert.equal((await balance(userId))?.diamonds, 20);
        assert.equal(await prisma.ledgerEntry.count({ where: { userId } }), 1);
        const start = Date.now();
        await Promise.all([
          membership.activatePaid(userId, "monthly", 30),
          membership.activatePaid(userId, "monthly", 30),
        ]);
        const expiry = (
          await prisma.membership.findUniqueOrThrow({ where: { userId } })
        ).expiresAt!.getTime();
        assert.ok(
          expiry >= start + 60 * 86_400_000 &&
            expiry <= Date.now() + 60 * 86_400_000,
        );
      },
    );

    await t.test(
      "真实 HTTP 下单、鉴权、跨账号拒绝、渠道校验与确认重试",
      async () => {
        // 只替换外部 Apple 响应，使用合成票据；实际 HTTP、守卫、服务和数据库保持真实。
        // 此测试证明履约行为，不构成 Apple 签名/购买人绑定或真实沙盒验收。
        const { privateKey } = generateKeyPairSync("ec", {
          namedCurve: "prime256v1",
        });
        config.set("APPLE_IAP_BUNDLE_ID", "com.lumio.app");
        config.set("APPLE_IAP_ISSUER_ID", "test-issuer");
        config.set("APPLE_IAP_KEY_ID", "test-key");
        config.set(
          "APPLE_IAP_PRIVATE_KEY",
          privateKey.export({ format: "pem", type: "pkcs8" }).toString(),
        );
        const realFetch = globalThis.fetch;
        let appleCalls = 0;
        const stub = t.mock.method(
          globalThis,
          "fetch",
          async (...args: Parameters<typeof fetch>) => {
            if (
              String(args[0]).startsWith(
                "https://api.storekit-sandbox.itunes.apple.com/",
              )
            ) {
              appleCalls++;
              const payload = Buffer.from(
                JSON.stringify({ productId: "lumio.diamonds.30" }),
              ).toString("base64url");
              return Response.json({
                signedTransactionInfo: `test.${payload}.test`,
              });
            }
            assert.ok(
              String(args[0]).startsWith(base),
              "禁止测试连接外部支付渠道",
            );
            return realFetch(...args);
          },
        );
        try {
          const userId = await user();
          const other = await user();
          const token = jwt.sign({ sub: userId, typ: "access" });
          const otherToken = jwt.sign({ sub: other, typ: "access" });
          const post = (path: string, body: unknown, access?: string) =>
            fetch(`${base}${path}`, {
              method: "POST",
              headers: {
                "content-type": "application/json",
                ...(access ? { authorization: `Bearer ${access}` } : {}),
              },
              body: JSON.stringify(body),
            });
          const input = { skuId: "diamonds_30", channel: "apple_iap" };
          assert.equal((await post("/commerce/orders", input)).status, 401);
          assert.equal(
            (await post("/commerce/orders", { ...input, amountCny: 1 }, token))
              .status,
            400,
          );
          const created = await post("/commerce/orders", input, token);
          assert.equal(created.status, 201);
          const body = (await created.json()) as {
            orderId: string;
            status: string;
          };
          assert.equal(body.status, "pending");
          const confirmation = {
            orderId: body.orderId,
            transactionId: receipt(),
          };
          assert.equal(
            (await post("/commerce/orders/apple", confirmation, otherToken))
              .status,
            404,
          );
          const wrongChannel = await order(userId, "diamonds_30", "alipay");
          assert.equal(
            (
              await post(
                "/commerce/orders/apple",
                { ...confirmation, orderId: wrongChannel.id },
                token,
              )
            ).status,
            400,
          );
          assert.equal(appleCalls, 0);
          for (let attempt = 0; attempt < 2; attempt++) {
            const response = await post(
              "/commerce/orders/apple",
              confirmation,
              token,
            );
            assert.equal(response.status, 201);
            assert.equal(
              ((await response.json()) as { status: string }).status,
              "fulfilled",
            );
          }
          const second = await order(userId);
          assert.equal(
            (
              await post(
                "/commerce/orders/apple",
                { ...confirmation, orderId: second.id },
                token,
              )
            ).status,
            409,
          );
          assert.equal((await load(second.id)).status, "pending");
          const response = await fetch(`${base}/me/wallet`, {
            headers: { authorization: `Bearer ${token}` },
          });
          assert.equal(response.status, 200);
          assert.equal(
            ((await response.json()) as { diamonds: number }).diamonds,
            330,
          );
        } finally {
          stub.mock.restore();
        }
      },
    );
  },
);
