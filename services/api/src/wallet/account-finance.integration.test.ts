import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import test from "node:test";
import type { INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { Prisma, PrismaClient, type User } from "@prisma/client";
import { LedgerPage, OwnOrderDetail, OwnOrderPage } from "@lumio/shared";
import { configureHttp } from "../http";
import { PrismaService } from "../prisma/prisma.service";
import { postgresIntegrationEnabled } from "../testing/postgres";
import { createAccountFinanceFixture } from "../testing/account-finance-fixture";

test(
  "PostgreSQL + HTTP: own order snapshots and complete bounded ledger pagination",
  { skip: !postgresIntegrationEnabled(), timeout: 60_000 },
  async (t) => {
    const prisma = new PrismaClient();
    const users: User[] = [];
    const fixtures: Awaited<ReturnType<typeof createAccountFinanceFixture>>[] =
      [];
    let app: INestApplication | undefined;
    const extraLedgerIds: string[] = [],
      extraOrderIds: string[] = [];
    t.after(async () => {
      try {
        await app?.close();
        await prisma.ledgerEntry.deleteMany({
          where: { id: { in: extraLedgerIds } },
        });
        await prisma.order.deleteMany({ where: { id: { in: extraOrderIds } } });
        for (const fixture of fixtures.reverse()) await fixture.cleanup();
        await prisma.user.deleteMany({
          where: { id: { in: users.map((u) => u.id) } },
        });
      } finally {
        await prisma.$disconnect();
      }
    });
    for (const name of ["A", "B", "empty", "deleted"])
      users.push(
        await prisma.user.create({ data: { nickname: `finance-${name}` } }),
      );
    const a = await createAccountFinanceFixture(prisma, users[0]!.id);
    fixtures.push(a);
    const b = await createAccountFinanceFixture(prisma, users[1]!.id, {
      ledgerCount: 2,
      orderCount: 5,
    });
    fixtures.push(b);
    const d = await createAccountFinanceFixture(prisma, users[3]!.id, {
      ledgerCount: 2,
      orderCount: 5,
    });
    fixtures.push(d);
    const { AppModule } = await import("../app.module");
    app = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    configureHttp(app);
    await app.listen(0, "127.0.0.1");
    const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api`;
    const jwt = app.get(JwtService),
      apiPrisma = app.get(PrismaService);
    const tokens = users.map((u) => jwt.sign({ sub: u.id, typ: "access" }));
    async function req(
      path: string,
      status = 200,
      actor = 0,
      init: RequestInit = {},
    ) {
      const r = await fetch(base + path, {
        ...init,
        headers: {
          ...(actor >= 0 ? { authorization: `Bearer ${tokens[actor]}` } : {}),
          ...init.headers,
        },
      });
      const data = await r.json();
      assert.equal(r.status, status, `${path}: ${JSON.stringify(data)}`);
      if (status === 200 && path !== "/auth/account")
        assert.match(r.headers.get("cache-control") ?? "", /no-store/);
      return data;
    }
    const ledger = async (query = "", actor = 0) =>
      LedgerPage.parse(await req(`/me/ledger${query}`, 200, actor));
    const order = async (id: string, query = "", actor = 0) =>
      OwnOrderDetail.parse(await req(`/me/orders/${id}${query}`, 200, actor));
    const list = async (query = "", actor = 0) =>
      OwnOrderPage.parse(await req(`/me/orders${query}`, 200, actor));
    async function insertLedger(
      userId: string,
      referenceType: string,
      referenceId: string,
    ) {
      const id = `extra-${randomUUID()}`;
      extraLedgerIds.push(id);
      return prisma.ledgerEntry.create({
        data: {
          id,
          userId,
          kind: "buyer_top_up",
          title: "synthetic historical reference",
          diamonds: 5,
          tickets: 0,
          balanceDiamonds: 999,
          balanceTickets: 4,
          referenceType,
          referenceId,
          idempotencyKey: id,
          createdAt: new Date("2026-02-01T00:00:00.000Z"),
        },
      });
    }
    const forged = await insertLedger(users[0]!.id, "order", b.ids.topup);
    const nonexistent = await insertLedger(
      users[0]!.id,
      "order",
      "missing-order",
    );
    const wrongKind = await insertLedger(users[0]!.id, "other", a.ids.topup);
    const otherOwners = await insertLedger(users[1]!.id, "order", a.ids.topup);
    const extraTopup = await insertLedger(users[0]!.id, "order", a.ids.topup);
    const extraBonus = await insertLedger(
      users[0]!.id,
      "order_bonus",
      `${a.ids.topup}:bonus`,
    );
    const snapshot = async () => ({
      orders: await prisma.order.findMany({
        where: { userId: { in: users.map((u) => u.id) } },
        orderBy: { id: "asc" },
      }),
      payments: await prisma.payment.findMany({
        where: { order: { userId: { in: users.map((u) => u.id) } } },
        orderBy: { id: "asc" },
      }),
      ledger: await prisma.ledgerEntry.findMany({
        where: { userId: { in: users.map((u) => u.id) } },
        orderBy: { id: "asc" },
      }),
      wallets: await prisma.wallet.findMany({
        where: { userId: { in: users.map((u) => u.id) } },
        orderBy: { userId: "asc" },
      }),
    });
    await t.test(
      "strict read-only owner scope, unknown history, explicit safe projections and no initialization writes",
      async () => {
        const before = await snapshot();
        const raw = await req(`/me/orders/${a.ids.topup}`),
          serialized = JSON.stringify(raw);
        for (const secret of [...Object.values(a.paymentSecrets), users[0]!.id])
          assert.equal(serialized.includes(secret), false);
        const detail = OwnOrderDetail.parse(raw);
        assert.equal(detail.order.amountCny, 37);
        assert.equal(detail.order.skuId, "retired_diamond_pack");
        assert.equal(detail.order.status, "fulfilled");
        assert.equal(detail.order.channel, "apple_iap");
        assert.deepEqual(
          Object.keys((raw as any).order).sort(),
          [
            "id",
            "kind",
            "skuId",
            "amountCny",
            "status",
            "channel",
            "createdAt",
            "paidAt",
          ].sort(),
        );
        const member = await order(a.ids.member);
        assert.equal(member.order.channel, null);
        assert.equal(member.ledger.items[0]!.diamonds, 20);
        const unknown = await order(a.ids.unknown);
        assert.equal(unknown.order.kind, "legacy_kind");
        assert.equal(unknown.order.channel, "legacy_channel");
        assert.equal((await order(a.ids.pending)).order.status, "pending");
        assert.equal((await order(a.ids.pending)).order.paidAt, null);
        assert.equal((await order(a.ids.paid)).order.status, "paid");
        assert.deepEqual((await order(a.ids.paid)).ledger.items, []);
        assert.deepEqual(await list("", 2), { items: [], nextCursor: null });
        assert.deepEqual(await ledger("", 2), { items: [], nextCursor: null });
        for (const path of [
          "/me/orders",
          "/me/ledger",
          `/me/orders/${a.ids.topup}`,
        ])
          await req(path, 401, -1);
        await req(`/me/orders/${b.ids.topup}`, 404);
        await req("/me/orders/unknown", 404);
        for (const query of [
          "limit=0",
          "limit=101",
          "limit=1.5",
          "limit=no",
          "cursor=",
          `cursor=${"x".repeat(201)}`,
          `userId=${users[1]!.id}`,
        ]) {
          await req(`/me/orders?${query}`, 400);
          await req(`/me/ledger?${query}`, 400);
          await req(`/me/orders/${a.ids.topup}?${query}`, 400);
        }
        await req("/me/orders?status=unknown", 400);
        await req(`/me/orders?cursor=${b.ids.topup}`, 400);
        await req("/me/orders?cursor=missing", 400);
        await req(`/me/ledger?cursor=${otherOwners.id}`, 400);
        await req("/me/ledger?cursor=missing", 400);
        await req(`/me/orders/${a.ids.topup}?cursor=${wrongKind.id}`, 400);
        await req(`/me/orders/${a.ids.topup}?cursor=${otherOwners.id}`, 400);
        assert.deepEqual(await snapshot(), before);
        assert.equal(
          await prisma.wallet.count({ where: { userId: users[2]!.id } }),
          0,
        );
      },
    );
    await t.test(
      "all >100 ledger records traverse timestamp ties and verified same-owner order links",
      async () => {
        const expected = await prisma.ledgerEntry.findMany({
          where: { userId: users[0]!.id },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        });
        const actual: ReturnType<typeof LedgerPage.parse>["items"] = [];
        let cursor: string | null = null;
        do {
          const page = await ledger(
            `?limit=17${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
          );
          actual.push(...page.items);
          cursor = page.nextCursor;
        } while (cursor);
        assert.ok(actual.length > 100);
        assert.deepEqual(
          actual.map((e) => e.id),
          expected.map((e) => e.id),
        );
        assert.equal(new Set(actual.map((e) => e.id)).size, expected.length);
        for (const row of actual) {
          const persisted = expected.find((e) => e.id === row.id)!;
          assert.equal(row.balanceDiamonds, persisted.balanceDiamonds);
          assert.equal(row.balanceTickets, persisted.balanceTickets);
          assert.equal("referenceType" in row, false);
          assert.equal("referenceId" in row, false);
        }
        for (const id of [forged.id, nonexistent.id, wrongKind.id])
          assert.equal(actual.find((e) => e.id === id)!.orderId, null);
        assert.equal(
          actual.find((e) => e.id === extraTopup.id)!.orderId,
          a.ids.topup,
        );
        assert.equal(
          actual.find((e) => e.id === a.ledger[1]!.id)!.orderId,
          a.ids.member,
        );
        const detailIds: string[] = [];
        cursor = null;
        do {
          const detail = await order(
            a.ids.topup,
            `?limit=1${cursor ? `&cursor=${cursor}` : ""}`,
          );
          assert.equal(detail.order.id, a.ids.topup);
          detailIds.push(...detail.ledger.items.map((e) => e.id));
          cursor = detail.ledger.nextCursor;
        } while (cursor);
        assert.deepEqual(
          new Set(detailIds),
          new Set([extraTopup.id, extraBonus.id, a.ledger[0]!.id]),
        );
      },
    );
    await t.test(
      "order and ledger keysets ignore newer insertions until refresh without repeating or losing prior records",
      async () => {
        const expectedOrders = a.orders.map((o) => o.id);
        const expectedLedger = (
          await prisma.ledgerEntry.findMany({
            where: { userId: users[0]!.id },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          })
        ).map((e) => e.id);
        const firstOrders = await list("?limit=3"),
          firstLedger = await ledger("?limit=30");
        const newOrderId = `new-${randomUUID()}`;
        extraOrderIds.push(newOrderId);
        await prisma.order.create({
          data: {
            id: newOrderId,
            userId: users[0]!.id,
            kind: "topup",
            skuId: "future-sku",
            amountCny: 17,
          },
        });
        const newest = await insertLedger(users[0]!.id, "order", newOrderId);
        await prisma.ledgerEntry.update({
          where: { id: newest.id },
          data: { createdAt: new Date() },
        });
        const orders = firstOrders.items.map((o) => o.id),
          entries = firstLedger.items.map((e) => e.id);
        let cursor = firstOrders.nextCursor;
        while (cursor) {
          const page = await list(`?limit=3&cursor=${cursor}`);
          orders.push(...page.items.map((o) => o.id));
          cursor = page.nextCursor;
        }
        cursor = firstLedger.nextCursor;
        while (cursor) {
          const page = await ledger(`?limit=30&cursor=${cursor}`);
          entries.push(...page.items.map((e) => e.id));
          cursor = page.nextCursor;
        }
        assert.deepEqual(orders, expectedOrders);
        assert.deepEqual(entries, expectedLedger);
        assert.equal((await list()).items[0]!.id, newOrderId);
        assert.equal((await ledger()).items[0]!.id, newest.id);
        const fulfilled = await list("?status=fulfilled&limit=100");
        assert.ok(fulfilled.items.length > 0);
        assert.ok(fulfilled.items.every((o) => o.status === "fulfilled"));
      },
    );
    // Wrap only a real transaction's read to create a deterministic mid-snapshot race.
    async function gatedOrderRead(
      orderId: string,
      run: (arrived: Promise<void>, release: () => void) => Promise<void>,
    ) {
      const original = apiPrisma.$transaction.bind(apiPrisma);
      let entered!: () => void, release!: () => void;
      const arrived = new Promise<void>((r) => {
          entered = r;
        }),
        hold = new Promise<void>((r) => {
          release = r;
        });
      let first = true;
      apiPrisma.$transaction = ((
        work: (tx: Prisma.TransactionClient) => Promise<unknown>,
        options?: { isolationLevel?: Prisma.TransactionIsolationLevel },
      ) =>
        original(async (tx) => {
          const proxy = new Proxy(tx, {
            get(target, key) {
              if (key !== "order") return Reflect.get(target, key);
              return new Proxy(target.order, {
                get(delegate, method) {
                  if (method !== "findFirst")
                    return Reflect.get(delegate, method);
                  return async (
                    ...args: Parameters<typeof delegate.findFirst>
                  ) => {
                    const value = await delegate.findFirst(...args);
                    if (first && value?.id === orderId) {
                      first = false;
                      entered();
                      await hold;
                    }
                    return value;
                  };
                },
              });
            },
          });
          return work(proxy);
        }, options)) as typeof apiPrisma.$transaction;
      try {
        await run(arrived, release);
      } finally {
        release();
        apiPrisma.$transaction = original;
      }
    }
    await t.test(
      "order detail observes one DB snapshot while fulfillment commits order and ledger together",
      async () => {
        await gatedOrderRead(a.ids.paid, async (arrived, release) => {
          const pending = order(a.ids.paid);
          await arrived;
          const id = `consistent-${randomUUID()}`;
          extraLedgerIds.push(id);
          await prisma.$transaction(async (tx) => {
            await tx.order.update({
              where: { id: a.ids.paid },
              data: { status: "fulfilled" },
            });
            await tx.ledgerEntry.create({
              data: {
                id,
                userId: users[0]!.id,
                kind: "buyer_top_up",
                title: "synthetic fulfillment",
                diamonds: 1,
                balanceDiamonds: 1000,
                balanceTickets: 4,
                referenceType: "order",
                referenceId: a.ids.paid,
                idempotencyKey: id,
              },
            });
          });
          release();
          const prior = await pending;
          assert.equal(prior.order.status, "paid");
          assert.deepEqual(prior.ledger.items, []);
          const next = await order(a.ids.paid);
          assert.equal(next.order.status, "fulfilled");
          assert.equal(next.ledger.items[0]!.id, id);
        });
      },
    );
    await t.test(
      "deletion revokes an in-flight read and every later order or ledger read",
      async () => {
        await gatedOrderRead(d.ids.topup, async (arrived, release) => {
          const pending = req(`/me/orders/${d.ids.topup}`, 401, 3);
          await arrived;
          await req("/auth/account", 200, 3, { method: "DELETE" });
          release();
          await pending;
        });
        await req("/me/orders", 401, 3);
        await req("/me/ledger", 401, 3);
        await req(`/me/orders/${d.ids.topup}`, 401, 3);
      },
    );
  },
);
