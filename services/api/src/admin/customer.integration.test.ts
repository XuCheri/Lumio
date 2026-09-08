import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient } from "@prisma/client";
import {
  CustomerAsset,
  CustomerDetail,
  CustomerLedger,
  CustomerOrder,
  CustomerOrderDetail,
  CustomerSummary,
} from "@lumio/shared";
import type { CustomerPage } from "@lumio/shared";
import { configureHttp } from "../http";
import {
  ADMIN_TEST_PASSWORD,
  createAdminFixture,
} from "../testing/admin-fixture";
import { createGachaFixture } from "../testing/gacha-fixture";
import { createCustomerFixture } from "../testing/customer-fixture";
import { postgresIntegrationEnabled } from "../testing/postgres";

test(
  "PostgreSQL + HTTP: 用户、订单和余额流水查询",
  { skip: !postgresIntegrationEnabled() },
  async (t) => {
    const { AppModule } = await import("../app.module");
    const app = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    const prisma = new PrismaClient();
    const admins = await createAdminFixture(prisma);
    const fixture = await createGachaFixture(prisma);
    const customer = await createCustomerFixture(
      prisma,
      fixture.userId,
      `customer-${randomUUID()}`,
    );
    const other = await fixture.createUser(0);
    const noWallet = await prisma.user.create({
      data: {
        nickname: "注销无钱包",
        deletedAt: new Date(),
        phone: "legacy-phone-secret",
        passwordHash: "PRIVATE_PASSWORD_HASH",
      },
    });
    t.after(async () => {
      try {
        await app.close();
        await customer.cleanup();
        await prisma.order.deleteMany({ where: { userId: other } });
        await prisma.user.delete({ where: { id: noWallet.id } });
        await fixture.cleanup();
        await admins.cleanup();
      } finally {
        await prisma.$disconnect();
      }
    });
    await fixture.service.draw(fixture.userId, {
      poolId: fixture.poolId,
      poolVersionId: fixture.versionId,
      mode: "single",
      idempotencyKey: "customer-query-draw",
    });
    configureHttp(app);
    await app.listen(0, "127.0.0.1");
    const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api/admin`;
    let owner = "",
      viewer = "";
    async function req<T = any>(
      path: string,
      expected = 200,
      init: RequestInit = {},
    ) {
      const res = await fetch(base + path, {
        ...init,
        headers: { cookie: owner, ...init.headers },
      });
      const body = (await res.json()) as T;
      assert.equal(res.status, expected, `${path}: ${JSON.stringify(body)}`);
      if (expected === 200 && init.method !== "POST")
        assert.equal(res.headers.get("cache-control"), "no-store");
      return { body, res };
    }
    const paths = [
      "/users",
      `/users/${fixture.userId}`,
      `/users/${fixture.userId}/ledger`,
      `/users/${fixture.userId}/assets`,
      "/orders",
      `/orders/${customer.ids.topup}`,
    ];
    await t.test("匿名、App JWT 和 viewer 均不能读取用户交易资料", async () => {
      for (const path of paths) {
        await req(path, 401);
        await req(path, 401, {
          headers: {
            authorization: `Bearer ${app.get(JwtService).sign({ sub: fixture.userId, typ: "access" })}`,
          },
        });
      }
      for (const role of ["owner", "viewer"] as const) {
        const { res } = await req("/auth/login", 200, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://127.0.0.1:3002",
            cookie: "",
          },
          body: JSON.stringify({
            username: admins[role].username,
            password: ADMIN_TEST_PASSWORD,
          }),
        });
        const cookie = res.headers.get("set-cookie")!.split(";")[0]!;
        if (role === "owner") owner = cookie;
        else viewer = cookie;
      }
      for (const path of paths)
        await req(path, 403, { headers: { cookie: viewer } });
    });
    await t.test(
      "严格验证分页、状态、日期范围与不存在的用户或订单",
      async () => {
        for (const path of [
          "/users?page=0",
          "/users?page=1.5",
          "/users?pageSize=101",
          "/users?pageSize=",
          "/users?status=disabled",
          "/users?unexpected=1",
          "/users?q=x&q=y",
          "/orders?status=unknown",
          "/orders?from=2026-02-30T00:00:00Z",
          "/orders?from=2026-09-01",
          "/orders?from=2026-09-02T00:00:00Z&to=2026-09-01T00:00:00Z",
          `/users/${other}/ledger?kind=unknown`,
        ])
          await req(path, 400);
        for (const path of [
          "/users/missing",
          "/users/missing/ledger",
          "/users/missing/assets",
          "/orders/missing",
          "/orders?userId=missing",
        ])
          await req(path, 404);
      },
    );
    await t.test(
      "用户搜索、脱敏、空钱包和注销状态；读取不创建钱包",
      async () => {
        const { body } = await req<CustomerPage<CustomerSummary>>(
          `/users?q=${fixture.userId}`,
        );
        assert.equal(body.total, 1);
        CustomerSummary.parse(body.items[0]);
        assert.equal(body.items[0]!.maskedPhone, "138****1234");
        const detail = CustomerDetail.parse(
          (await req(`/users/${fixture.userId}`)).body,
        );
        assert.equal(detail.wallet?.diamonds, 1310);
        assert.equal(detail.orderCount, 3);
        assert.equal(detail.assetCount, 1);
        const deleted = (await req(`/users/${noWallet.id}`)).body;
        assert.equal(deleted.wallet, null);
        assert.equal(deleted.maskedPhone, "***");
        assert.ok(deleted.deletedAt);
        assert.ok(!JSON.stringify(deleted).includes("PRIVATE_PASSWORD"));
        assert.ok(!JSON.stringify(deleted).includes("legacy-phone"));
        assert.equal(
          (await req(`/users?q=${noWallet.id}&status=active`)).body.total,
          0,
        );
        assert.equal(
          (await req(`/users?q=${noWallet.id}&status=deleted`)).body.total,
          1,
        );
        assert.equal(
          await prisma.wallet.findUnique({ where: { userId: noWallet.id } }),
          null,
        );
        await prisma.user.update({
          where: { id: other },
          data: { nickname: "literal%_needle" },
        });
        assert.equal((await req("/users?q=%25_needle")).body.total, 1);
        assert.equal(
          (await req(`/users?q=${encodeURIComponent(detail.lumioNo!)}`)).body
            .total,
          1,
        );
      },
    );
    await t.test(
      "同时间订单稳定分页，金额按元，旧订单和支付回执不改写",
      async () => {
        const one = (
          await req<CustomerPage<CustomerOrder>>(
            `/orders?userId=${fixture.userId}&pageSize=1`,
          )
        ).body;
        const two = (
          await req<CustomerPage<CustomerOrder>>(
            `/orders?userId=${fixture.userId}&pageSize=1&page=2`,
          )
        ).body;
        assert.equal(one.total, 3);
        assert.notEqual(one.items[0]!.id, two.items[0]!.id);
        assert.ok(one.items[0]!.id > two.items[0]!.id);
        const paid = (
          await req(`/orders?userId=${fixture.userId}&status=fulfilled`)
        ).body;
        assert.equal(paid.total, 2);
        const detail = (await req(`/orders/${customer.ids.topup}`)).body;
        CustomerOrderDetail.parse(detail);
        assert.equal(detail.amountCny, 30);
        assert.equal(detail.externalId.endsWith("channel-transaction"), true);
        assert.ok(!JSON.stringify(detail).includes("SECRET_TEST_RECEIPT"));
        assert.ok(!JSON.stringify(detail).includes("13800001234"));
        assert.equal(
          (await req(`/orders?q=${customer.ids.topup}`)).body.total,
          1,
        );
        const pending = CustomerOrderDetail.parse(
          (await req(`/orders/${customer.ids.pending}`)).body,
        );
        assert.equal(pending.kind, "legacy_kind");
        assert.equal(pending.channel, null);
        assert.equal(pending.paidAt, null);
        assert.equal(pending.status, "pending");
        assert.equal(
          (
            await req(
              `/orders?userId=${fixture.userId}&from=${customer.at.toISOString()}&to=${customer.at.toISOString()}`,
            )
          ).body.total,
          3,
        );
        assert.equal(
          (
            await req(
              `/orders?userId=${fixture.userId}&from=${new Date(customer.at.getTime() + 1).toISOString()}`,
            )
          ).body.total,
          0,
        );
      },
    );
    await t.test(
      "到账和会员赠钻可回溯；外部用户、悬空与伪造订单引用不产生跳转",
      async () => {
        for (const [orderId, diamonds, balance] of [
          [customer.ids.topup, 300, 1300],
          [customer.ids.member, 20, 1320],
        ] as const) {
          const ledger = (
            await req<CustomerPage<CustomerLedger>>(
              `/users/${fixture.userId}/ledger?orderId=${orderId}`,
            )
          ).body;
          assert.equal(ledger.total, 1);
          const entry = CustomerLedger.parse(ledger.items[0]);
          assert.equal(entry.diamonds, diamonds);
          assert.equal(entry.balanceDiamonds, balance);
          assert.equal(entry.linkedOrderId, orderId);
        }
        await req(`/users/${other}/ledger?orderId=${customer.ids.topup}`, 404);
        await prisma.ledgerEntry.create({
          data: {
            userId: other,
            kind: "buyer_top_up",
            title: "错误历史关联",
            diamonds: 0,
            balanceDiamonds: 0,
            balanceTickets: 0,
            referenceType: "order",
            referenceId: customer.ids.topup,
            idempotencyKey: "bad-reference",
          },
        });
        assert.equal(
          (await req(`/users/${other}/ledger`)).body.items[0].linkedOrderId,
          null,
        );
        const draw = (
          await req<CustomerPage<CustomerLedger>>(
            `/users/${fixture.userId}/ledger?kind=gacha_draw_debit`,
          )
        ).body;
        assert.equal(draw.total, 1);
        assert.equal(draw.items[0]!.diamonds, -10);
        assert.equal(draw.items[0]!.balanceDiamonds, 1310);
        const full = (await req(`/users/${fixture.userId}/ledger?pageSize=1`))
          .body;
        const next = (
          await req(`/users/${fixture.userId}/ledger?pageSize=1&page=2`)
        ).body;
        assert.equal(full.total, 4);
        assert.notEqual(full.items[0].id, next.items[0].id);
      },
    );
    await t.test(
      "权益查询只含记录，用户隔离且不暴露下载地址或存储密钥",
      async () => {
        const assets = (
          await req<CustomerPage<CustomerAsset>>(
            `/users/${fixture.userId}/assets`,
          )
        ).body;
        assert.equal(assets.total, 1);
        CustomerAsset.parse(assets.items[0]);
        assert.deepEqual(
          Object.keys(assets.items[0]!).sort(),
          [
            "id",
            "productId",
            "title",
            "status",
            "kind",
            "traceId",
            "acquiredAt",
            "expiresAt",
            "remainingUses",
          ].sort(),
        );
        assert.equal((await req(`/users/${other}/assets`)).body.total, 0);
        assert.equal(
          (await req(`/users/${fixture.userId}/assets?page=2&pageSize=1`)).body
            .items.length,
          0,
        );
      },
    );
    await t.test(
      "查询端点不接受余额修改，管理员失效后会话立即被拒绝",
      async () => {
        const before = await prisma.wallet.findUniqueOrThrow({
          where: { userId: fixture.userId },
        });
        await req(`/users/${fixture.userId}/ledger`, 404, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://127.0.0.1:3002",
          },
          body: JSON.stringify({ diamonds: 999999 }),
        });
        assert.deepEqual(
          await prisma.wallet.findUniqueOrThrow({
            where: { userId: fixture.userId },
          }),
          before,
        );
        await prisma.adminAccount.update({
          where: { id: admins.owner.id },
          data: { disabledAt: new Date() },
        });
        for (const path of paths) await req(path, 401);
      },
    );
  },
);
