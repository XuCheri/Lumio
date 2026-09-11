import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient } from "@prisma/client";
import {
  AlipayPending,
  AlipayPrepared,
  OrderView,
  findCommerceSku,
} from "@lumio/shared";
import { configureHttp } from "../http";
import { postgresIntegrationEnabled } from "../testing/postgres";
import {
  alipayFixture,
  alipayPaidFields,
} from "../testing/alipay-signature-fixture";
import { WalletService } from "../wallet/wallet.service";

test(
  "PostgreSQL + HTTP: Alipay signed orders, notifications, recovery and atomic delivery",
  { skip: !postgresIntegrationEnabled() },
  async (t) => {
    const fixture = alipayFixture();
    let sequence = 0;
    async function scenario(
      run: (c: Awaited<ReturnType<typeof setup>>) => Promise<void>,
    ) {
      const c = await setup();
      try {
        await run(c);
      } finally {
        await c.cleanup();
      }
    }
    async function setup() {
      const { AppModule } = await import("../app.module");
      const app = await NestFactory.create(AppModule, {
        logger: false,
        abortOnError: false,
      });
      const config = app.get(ConfigService);
      for (const [key, value] of Object.entries(fixture.configuration))
        config.set(key, value);
      configureHttp(app);
      await app.listen(0, "127.0.0.1");
      const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api/commerce`;
      const prisma = new PrismaClient();
      const users = await Promise.all(
        [0, 1].map(() =>
          prisma.user.create({ data: { nickname: `ali-${randomUUID()}` } }),
        ),
      );
      const jwt = app.get(JwtService);
      const authorization = (userId = users[0]!.id) =>
        `Bearer ${jwt.sign({ sub: userId, typ: "access" })}`;
      const originalFetch = globalThis.fetch;
      const trades = new Map<string, Record<string, unknown>>();
      let calls = 0;
      let failGateway = false;
      const mock = t.mock.method(
        globalThis,
        "fetch",
        async (...args: Parameters<typeof fetch>) => {
          if (
            String(args[0]) ===
            "https://openapi-sandbox.dl.alipaydev.com/gateway.do"
          ) {
            calls++;
            const { fields, biz } = fixture.request(String(args[1]?.body));
            if (fields.method === "alipay.trade.close") {
              const trade = trades.get(String(biz.out_trade_no));
              let data: Record<string, unknown>;
              if (!trade)
                data = { code: "40004", sub_code: "ACQ.TRADE_NOT_EXIST" };
              else if (trade.trade_status === "WAIT_BUYER_PAY") {
                trades.set(String(biz.out_trade_no), {
                  ...trade,
                  trade_status: "TRADE_CLOSED",
                });
                data = {
                  code: "10000",
                  out_trade_no: biz.out_trade_no,
                  trade_no: trade.trade_no,
                };
              } else
                data = { code: "40004", sub_code: "ACQ.TRADE_HAS_SUCCESS" };
              return new Response(
                fixture.response(
                  data,
                  JSON.stringify(data),
                  "alipay_trade_close_response",
                ),
              );
            }
            assert.equal(fields.method, "alipay.trade.query");
            if (failGateway) return new Response("invalid", { status: 502 });
            return new Response(
              fixture.response(
                trades.get(String(biz.out_trade_no)) ?? {
                  code: "40004",
                  sub_code: "ACQ.TRADE_NOT_EXIST",
                },
              ),
            );
          }
          assert.ok(
            String(args[0]).startsWith(base),
            "Real vendor traffic is forbidden",
          );
          return originalFetch(...args);
        },
      );
      const post = (
        path: string,
        data: unknown,
        userId: string | null = users[0]!.id,
      ) =>
        fetch(base + path, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(userId ? { authorization: authorization(userId) } : {}),
          },
          body: JSON.stringify(data),
        });
      const create = async (
        skuId = "diamonds_30",
        requestId = randomUUID(),
        userId = users[0]!.id,
      ) => {
        const response = await post(
          "/orders/alipay",
          { skuId, requestId },
          userId,
        );
        assert.equal(response.status, 201, await response.clone().text());
        const prepared = AlipayPrepared.parse(await response.json());
        return { ...prepared, requestId };
      };
      const load = (id: string) =>
        prisma.order.findUniqueOrThrow({
          where: { id },
          include: { payment: true },
        });
      const balance = async (userId = users[0]!.id) =>
        (await prisma.wallet.findUnique({ where: { userId } }))?.diamonds ?? 0;
      const reconcile = (orderId: string, userId = users[0]!.id) =>
        post("/orders/alipay/reconcile", { orderId }, userId);
      const paid = (
        orderId: string,
        amount = "30.00",
        tradeNo = String(20260912000000000000n + BigInt(++sequence)),
      ) => {
        const fields = {
          ...alipayPaidFields(orderId, tradeNo),
          total_amount: amount,
        };
        trades.set(orderId, { code: "10000", ...fields });
        return fixture.signNotify(fields);
      };
      const notify = (data: Record<string, string>, suffix = "") =>
        fetch(base + "/alipay/notify", {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams(data).toString() + suffix,
        });
      const list = (userId = users[0]!.id, cursor = "") =>
        fetch(
          base +
            `/orders/alipay/pending${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`,
          { headers: { authorization: authorization(userId) } },
        );
      return {
        app,
        config,
        prisma,
        users,
        create,
        load,
        balance,
        post,
        reconcile,
        paid,
        notify,
        list,
        trades,
        calls: () => calls,
        fail: (value: boolean) => {
          failGateway = value;
        },
        async cleanup() {
          mock.mock.restore();
          try {
            await app.close();
            const userId = { in: users.map((u) => u.id) };
            await prisma.ledgerEntry.deleteMany({ where: { userId } });
            await prisma.order.deleteMany({ where: { userId } });
            await prisma.user.deleteMany({ where: { id: userId } });
          } finally {
            await prisma.$disconnect();
          }
        },
      };
    }

    await t.test(
      "retries and concurrent retries produce one signed order, with no wallet writes",
      () =>
        scenario(async (c) => {
          const key = randomUUID();
          const prepared = await Promise.all(
            Array.from({ length: 5 }, () => c.create("diamonds_30", key)),
          );
          assert.equal(new Set(prepared.map((p) => p.order.orderId)).size, 1);
          assert.equal(
            await c.prisma.order.count({ where: { userId: c.users[0]!.id } }),
            1,
          );
          for (const p of prepared) {
            const { biz } = fixture.request(p.orderString!);
            assert.equal(biz.out_trade_no, p.order.orderId);
            assert.equal(biz.total_amount, "30.00");
            assert.equal(p.environment, "sandbox");
          }
          assert.equal(await c.balance(), 0);
          assert.equal(c.calls(), 0);
          assert.equal(
            (
              await c.post("/orders/alipay", {
                skuId: "diamonds_6",
                requestId: key,
              })
            ).status,
            409,
          );
          assert.equal(
            (
              await c.post(
                "/orders/alipay",
                { skuId: "diamonds_30", requestId: key },
                c.users[1]!.id,
              )
            ).status,
            409,
          );
        }),
    );

    await t.test(
      "HTTP auth, strict DTO, unavailable channel, and other account queries reject before any payment mutation",
      () =>
        scenario(async (c) => {
          assert.equal(
            (
              await c.post(
                "/orders/alipay",
                { skuId: "diamonds_30", requestId: randomUUID() },
                null,
              )
            ).status,
            401,
          );
          for (const input of [
            { skuId: "invalid", requestId: randomUUID() },
            { skuId: "diamonds_30", requestId: "123" },
            { skuId: "diamonds_30", requestId: randomUUID(), amountCny: 1 },
          ])
            assert.equal((await c.post("/orders/alipay", input)).status, 400);
          assert.equal(
            (
              await c.post("/orders", {
                skuId: "diamonds_30",
                channel: "alipay",
              })
            ).status,
            400,
          );
          const p = await c.create();
          assert.equal(
            (await c.reconcile(p.order.orderId, c.users[1]!.id)).status,
            404,
          );
          assert.equal(
            AlipayPending.parse(await (await c.list(c.users[1]!.id)).json())
              .items.length,
            0,
          );
          c.config.set("ALIPAY_PUBLIC_KEY", "");
          assert.equal(
            (
              await c.post("/orders/alipay", {
                skuId: "diamonds_30",
                requestId: randomUUID(),
              })
            ).status,
            503,
          );
          assert.equal(await c.balance(), 0);
          assert.equal(c.calls(), 0);
        }),
    );

    await t.test(
      "real signed notification and concurrent query grant one credit; exact success acknowledgement and no buyer PII retained",
      () =>
        scenario(async (c) => {
          const p = await c.create();
          const body: Record<string, string> = {
            ...alipayPaidFields(p.order.orderId),
            buyer_id: "private-test-buyer",
            subject: "含 & + %25",
          };
          c.trades.set(p.order.orderId, { code: "10000", ...body });
          const responses = await Promise.all([
            c.notify(fixture.signNotify(body)),
            c.notify(fixture.signNotify(body)),
            c.reconcile(p.order.orderId),
          ]);
          assert.equal(responses[0]!.status, 200);
          assert.equal(await responses[0]!.text(), "success");
          assert.equal(await responses[1]!.text(), "success");
          assert.equal(responses[2]!.status, 201);
          assert.equal(await c.balance(), 330);
          assert.equal(
            await c.prisma.ledgerEntry.count({
              where: { userId: c.users[0]!.id },
            }),
            1,
          );
          const row = await c.load(p.order.orderId);
          assert.equal(row.payment?.externalId, body.trade_no);
          assert.equal(row.status, "fulfilled");
          assert.ok(
            !JSON.stringify(row.payment?.raw).includes("private-test-buyer"),
          );
          assert.equal(
            (await c.create("diamonds_30", p.requestId)).orderString,
            null,
          );
        }),
    );

    await t.test(
      "forged, altered, duplicate-field and wrong-merchant notifications never grant credit",
      () =>
        scenario(async (c) => {
          const p = await c.create();
          const valid = c.paid(p.order.orderId);
          for (const data of [
            { ...valid, total_amount: "0.01" },
            { ...valid, sign_type: "RSA" },
            { ...valid, sign: "x" },
            fixture.signNotify({
              ...alipayPaidFields(p.order.orderId),
              app_id: "2021000000000002",
            }),
            fixture.signNotify({
              ...alipayPaidFields(p.order.orderId),
              seller_id: "2088000000000002",
            }),
            fixture.signNotify({
              ...alipayPaidFields(p.order.orderId),
              total_amount: "0.01",
            }),
          ])
            assert.equal((await c.notify(data)).status, 400);
          assert.equal(
            (await c.notify(valid, "&total_amount=0.01")).status,
            400,
          );
          assert.equal(
            (await c.post("/alipay/notify", valid, null)).status,
            400,
          );
          assert.equal(c.calls(), 0);
          assert.equal(await c.balance(), 0);
          assert.equal((await c.load(p.order.orderId)).status, "pending");
        }),
    );

    await t.test(
      "reinstall recovery paginates owned pending orders and can credit from verified query without native result or notification",
      () =>
        scenario(async (c) => {
          const p = await c.create();
          await c.prisma.order.createMany({
            data: Array.from({ length: 22 }, () => ({
              id: `ali_${randomUUID()}`,
              userId: c.users[0]!.id,
              skuId: "diamonds_30",
              kind: "topup",
              amountCny: 30,
            })),
          });
          const rows = await c.prisma.order.findMany({
            where: { userId: c.users[0]!.id, payment: { is: null } },
          });
          await c.prisma.payment.createMany({
            data: rows.map((row) => ({ orderId: row.id, channel: "alipay" })),
          });
          const first = AlipayPending.parse(await (await c.list()).json());
          const next = AlipayPending.parse(
            await (await c.list(c.users[0]!.id, first.nextCursor!)).json(),
          );
          assert.equal(first.items.length, 20);
          assert.equal(next.items.length, 3);
          assert.equal(next.nextCursor, null);
          assert.equal(
            new Set([...first.items, ...next.items].map((x) => x.orderId)).size,
            23,
          );
          c.paid(p.order.orderId);
          delete c.trades.get(p.order.orderId)!.gmt_payment;
          delete c.trades.get(p.order.orderId)!.send_pay_date;
          const recovered = await c.reconcile(p.order.orderId);
          assert.equal(recovered.status, 201);
          assert.equal(
            OrderView.parse(await recovered.json()).status,
            "fulfilled",
          );
          assert.equal(await c.balance(), 330);
          assert.equal(
            (
              (await c.load(p.order.orderId)).payment?.raw as {
                timestampSource: string;
              }
            ).timestampSource,
            "server_confirmation",
          );
        }),
    );

    await t.test(
      "cancelling unpaid orders closes them remotely; a payment winning the race is delivered instead of cancelled",
      () =>
        scenario(async (c) => {
          const unpaid = await c.create();
          c.trades.set(unpaid.order.orderId, {
            code: "10000",
            ...alipayPaidFields(unpaid.order.orderId),
            trade_status: "WAIT_BUYER_PAY",
          });
          assert.equal(
            (
              await c.post(
                "/orders/alipay/cancel",
                { orderId: unpaid.order.orderId },
                c.users[1]!.id,
              )
            ).status,
            404,
          );
          const cancelled = await c.post("/orders/alipay/cancel", {
            orderId: unpaid.order.orderId,
          });
          assert.equal(cancelled.status, 201);
          assert.equal(
            OrderView.parse(await cancelled.json()).status,
            "cancelled",
          );
          assert.equal(await c.balance(), 0);
          const paid = await c.create();
          c.paid(paid.order.orderId);
          const raced = await c.post("/orders/alipay/cancel", {
            orderId: paid.order.orderId,
          });
          assert.equal(raced.status, 201);
          assert.equal(OrderView.parse(await raced.json()).status, "fulfilled");
          assert.equal(await c.balance(), 330);
        }),
    );

    await t.test(
      "gateway failure, unpaid and unexpired missing trades remain recoverable; closed and expired missing trades stop payment",
      () =>
        scenario(async (c) => {
          const p = await c.create();
          c.fail(true);
          assert.equal((await c.reconcile(p.order.orderId)).status, 503);
          c.fail(false);
          assert.equal(
            OrderView.parse(await (await c.reconcile(p.order.orderId)).json())
              .status,
            "pending",
          );
          c.trades.set(p.order.orderId, {
            code: "10000",
            ...alipayPaidFields(p.order.orderId),
            trade_status: "WAIT_BUYER_PAY",
          });
          assert.equal(
            OrderView.parse(await (await c.reconcile(p.order.orderId)).json())
              .status,
            "pending",
          );
          c.trades.set(p.order.orderId, {
            code: "10000",
            ...alipayPaidFields(p.order.orderId),
            trade_status: "TRADE_CLOSED",
          });
          assert.equal(
            OrderView.parse(await (await c.reconcile(p.order.orderId)).json())
              .status,
            "cancelled",
          );
          const expired = await c.create();
          await c.prisma.order.update({
            where: { id: expired.order.orderId },
            data: { createdAt: new Date(Date.now() - 36 * 60_000) },
          });
          assert.equal(
            (await c.create("diamonds_30", expired.requestId)).orderString,
            null,
          );
          assert.equal(
            OrderView.parse(
              await (await c.reconcile(expired.order.orderId)).json(),
            ).status,
            "cancelled",
          );
          assert.equal(await c.balance(), 0);
        }),
    );

    await t.test(
      "late paid callback cannot deliver an already closed vendor trade, and query amount mismatch cannot deliver",
      () =>
        scenario(async (c) => {
          const p = await c.create();
          const notice = c.paid(p.order.orderId);
          c.trades.set(p.order.orderId, {
            code: "10000",
            ...alipayPaidFields(p.order.orderId),
            trade_status: "TRADE_CLOSED",
          });
          assert.equal((await c.notify(notice)).status, 200);
          assert.equal((await c.load(p.order.orderId)).status, "cancelled");
          const other = await c.create();
          c.paid(other.order.orderId, "0.01");
          assert.equal((await c.reconcile(other.order.orderId)).status, 503);
          assert.equal(await c.balance(), 0);
        }),
    );

    await t.test(
      "membership bonus failure rolls the entire delivery back; retry extends once and one trade cannot bind another order",
      () =>
        scenario(async (c) => {
          const p = await c.create("membership_monthly");
          const sku = findCommerceSku("membership_monthly")!;
          if (sku.kind !== "membership") throw new Error("fixture");
          c.paid(p.order.orderId, `${sku.amountCny}.00`);
          const wallet = c.app.get(WalletService);
          const original = wallet.creditDiamonds.bind(wallet);
          const failure = t.mock.method(
            wallet,
            "creditDiamonds",
            async (...args: Parameters<typeof original>) => {
              await original(...args);
              throw new Error("test rollback");
            },
          );
          try {
            assert.equal((await c.reconcile(p.order.orderId)).status, 500);
          } finally {
            failure.mock.restore();
          }
          assert.equal((await c.load(p.order.orderId)).status, "pending");
          assert.equal(
            (await c.load(p.order.orderId)).payment?.externalId,
            null,
          );
          assert.equal(
            await c.prisma.membership.count({
              where: { userId: c.users[0]!.id },
            }),
            0,
          );
          assert.equal(await c.balance(), 0);
          await Promise.all([
            c.reconcile(p.order.orderId),
            c.reconcile(p.order.orderId),
          ]);
          const first = await c.prisma.membership.findUniqueOrThrow({
            where: { userId: c.users[0]!.id },
          });
          assert.equal(await c.balance(), sku.bonusDiamonds);
          await c.reconcile(p.order.orderId);
          assert.deepEqual(
            await c.prisma.membership.findUniqueOrThrow({
              where: { userId: c.users[0]!.id },
            }),
            first,
          );
          const other = await c.create(
            "diamonds_30",
            randomUUID(),
            c.users[1]!.id,
          );
          c.paid(
            other.order.orderId,
            "30.00",
            (await c.load(p.order.orderId)).payment!.externalId!,
          );
          assert.equal(
            (await c.reconcile(other.order.orderId, c.users[1]!.id)).status,
            409,
          );
          assert.equal(await c.balance(c.users[1]!.id), 0);
        }),
    );
  },
);
