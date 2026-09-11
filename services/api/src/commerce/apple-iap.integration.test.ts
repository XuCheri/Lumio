import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient, type User } from "@prisma/client";
import { OrderView } from "@lumio/shared";
import { SignedDataVerifier } from "@apple/app-store-server-library";
import { configureHttp } from "../http";
import { postgresIntegrationEnabled } from "../testing/postgres";
import {
  appleFixtureConfiguration,
  applePurchasePayload,
  createAppleSignatureFixture,
} from "../testing/apple-signature-fixture";
import {
  AppleIapService,
  type AppleIapConfiguration,
} from "./apple-iap.service";

test(
  "PostgreSQL + HTTP: Apple signatures, account binding and atomic delivery",
  { skip: !postgresIntegrationEnabled() },
  async (t) => {
    const certificates = createAppleSignatureFixture();
    let sequence = 0;
    // Each scenario owns an API instance, real throttler, accounts and cleanup.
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
      const prisma = new PrismaClient();
      const config = app.get(ConfigService);
      for (const [key, value] of Object.entries(
        appleFixtureConfiguration(certificates.privateKey),
      ))
        config.set(key, value);
      const apple = app.get(AppleIapService);
      // Substitute only the trust anchor/revocation transport for ephemeral test certificates.
      // The official verifier, signature checks and production purchase validation remain real.
      const verifier = t.mock.method(
        apple as unknown as {
          createVerifier(s: AppleIapConfiguration): SignedDataVerifier;
        },
        "createVerifier",
        (s: AppleIapConfiguration) => certificates.verifier(s),
      );
      configureHttp(app);
      await app.listen(0, "127.0.0.1");
      const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api`;
      const users = (await Promise.all(
        [0, 1].map(() =>
          prisma.user.create({
            data: { nickname: `iap-test-${randomUUID()}` },
          }),
        ),
      )) as [User, User];
      const jwt = app.get(JwtService);
      const realFetch = globalThis.fetch;
      let appleCalls = 0;
      const payloads = new Map<string, object>();
      let upstream = async (id: string) =>
        Response.json({
          signedTransactionInfo: certificates.sign(payloads.get(id)!),
        });
      const fetchMock = t.mock.method(
        globalThis,
        "fetch",
        async (...args: Parameters<typeof fetch>) => {
          const url = String(args[0]);
          if (
            url.startsWith(
              "https://api.storekit-sandbox.itunes.apple.com/inApps/v1/transactions/",
            )
          ) {
            appleCalls++;
            return upstream(url.split("/").at(-1)!);
          }
          assert.ok(
            url.startsWith(base),
            "No external payment requests are permitted in this test",
          );
          return realFetch(...args);
        },
      );
      const post = (
        path: string,
        data: object,
        userId: string | null = users[0].id,
      ) =>
        fetch(`${base}${path}`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(userId
              ? {
                  authorization: `Bearer ${jwt.sign({ sub: userId, typ: "access" })}`,
                }
              : {}),
          },
          body: JSON.stringify(data),
        });
      const create = async (userId = users[0].id) => {
        const response = await post(
          "/commerce/orders",
          { skuId: "diamonds_30", channel: "apple_iap" },
          userId,
        );
        assert.equal(response.status, 201, await response.clone().text());
        const view = OrderView.parse(await response.json());
        const transactionId = String(2000000000000000n + BigInt(++sequence));
        const payload = applePurchasePayload(view.appAccountToken!, {
          transactionId,
          originalTransactionId: transactionId,
        });
        payloads.set(transactionId, payload);
        const confirmation = { orderId: view.orderId, transactionId };
        return { view, payload, confirmation };
      };
      const load = (id: string) =>
        prisma.order.findUniqueOrThrow({
          where: { id },
          include: { payment: true },
        });
      const assertUnpaid = async (id: string) => {
        const row = await load(id);
        assert.equal(row.status, "pending");
        assert.equal(row.paidAt, null);
        assert.equal(row.payment?.externalId, null);
        assert.equal(row.payment?.raw, null);
        assert.equal(
          await prisma.ledgerEntry.count({ where: { userId: row.userId } }),
          0,
        );
        assert.equal(
          await prisma.wallet.count({ where: { userId: row.userId } }),
          0,
        );
      };
      return {
        app,
        prisma,
        config,
        users,
        post,
        create,
        load,
        assertUnpaid,
        calls: () => appleCalls,
        setUpstream: (value: typeof upstream) => {
          upstream = value;
        },
        async cleanup() {
          fetchMock.mock.restore();
          verifier.mock.restore();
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
      "unfinished purchase recovery resolves only the current owner's server binding, without local order IDs",
      () =>
        scenario(async (c) => {
          const first = await c.create();
          const input = {
            appAccountToken: first.view.appAccountToken,
            transactionId: first.confirmation.transactionId,
          };
          const path = "/commerce/orders/apple/recover";
          assert.equal((await c.post(path, input, null)).status, 401);
          assert.equal(
            (await c.post(path, { ...input, appAccountToken: "not-a-uuid" }))
              .status,
            400,
          );
          assert.equal(
            (await c.post(path, { ...input, transactionId: "../wrong" }))
              .status,
            400,
          );
          assert.equal(
            (await c.post(path, { ...input, orderId: first.view.orderId }))
              .status,
            400,
          );
          assert.equal((await c.post(path, input, c.users[1].id)).status, 404);
          assert.equal(
            (await c.post(path, { ...input, appAccountToken: randomUUID() }))
              .status,
            404,
          );
          assert.equal(c.calls(), 0);
          await c.assertUnpaid(first.view.orderId);
          const results = await Promise.all(
            Array.from({ length: 4 }, () => c.post(path, input)),
          );
          for (const result of results) {
            assert.equal(result.status, 201);
            const recovered = OrderView.parse(await result.json());
            assert.equal(recovered.orderId, first.view.orderId);
            assert.equal(recovered.status, "fulfilled");
          }
          assert.equal((await c.post(path, input)).status, 201);
          assert.equal(
            (
              await c.prisma.wallet.findUniqueOrThrow({
                where: { userId: c.users[0].id },
              })
            ).diamonds,
            330,
          );
          assert.equal(
            await c.prisma.ledgerEntry.count({
              where: { userId: c.users[0].id },
            }),
            1,
          );
          const second = await c.create();
          assert.equal(
            (
              await c.post(path, {
                ...input,
                appAccountToken: second.view.appAccountToken,
              })
            ).status,
            400,
          );
          assert.equal((await c.load(second.view.orderId)).status, "pending");
        }),
    );

    await t.test(
      "auth, request validation, legacy and foreign-account orders reject before Apple lookup",
      () =>
        scenario(async (c) => {
          const input = { skuId: "diamonds_30", channel: "apple_iap" };
          assert.equal(
            (await c.post("/commerce/orders", input, null)).status,
            401,
          );
          assert.equal(
            (
              await c.post("/commerce/orders", {
                ...input,
                appAccountToken: randomUUID(),
              })
            ).status,
            400,
          );
          const order = await c.create();
          assert.equal(
            (
              await c.post(
                "/commerce/orders/apple",
                order.confirmation,
                c.users[1].id,
              )
            ).status,
            404,
          );
          assert.equal(
            (
              await c.post("/commerce/orders/apple", {
                ...order.confirmation,
                transactionId: "../123",
              })
            ).status,
            400,
          );
          await c.prisma.payment.update({
            where: { orderId: order.view.orderId },
            data: { appAccountToken: null },
          });
          assert.equal(
            (await c.post("/commerce/orders/apple", order.confirmation)).status,
            409,
          );
          await c.prisma.payment.update({
            where: { orderId: order.view.orderId },
            data: { channel: "alipay" },
          });
          assert.equal(
            (await c.post("/commerce/orders/apple", order.confirmation)).status,
            400,
          );
          assert.equal(c.calls(), 0);
          await c.assertUnpaid(order.view.orderId);
        }),
    );
    await t.test(
      "signed purchase, concurrent confirmations and retry deliver exactly once; another order cannot reuse it",
      () =>
        scenario(async (c) => {
          const order = await c.create();
          const replies = await Promise.all(
            Array.from({ length: 6 }, () =>
              c.post("/commerce/orders/apple", order.confirmation),
            ),
          );
          for (const response of replies) {
            assert.equal(response.status, 201, await response.clone().text());
            assert.equal(
              OrderView.parse(await response.json()).status,
              "fulfilled",
            );
          }
          const saved = await c.load(order.view.orderId);
          assert.equal(saved.paidAt!.getTime(), order.payload.purchaseDate);
          assert.equal(
            (saved.payment!.raw as { appAccountToken: string }).appAccountToken,
            order.view.appAccountToken,
          );
          assert.equal(
            (await c.post("/commerce/orders/apple", order.confirmation)).status,
            201,
          );
          assert.deepEqual(await c.load(order.view.orderId), saved);
          const second = await c.create();
          assert.notEqual(
            second.view.appAccountToken,
            order.view.appAccountToken,
          );
          assert.equal(
            (
              await c.post("/commerce/orders/apple", {
                ...order.confirmation,
                orderId: second.view.orderId,
              })
            ).status,
            400,
          );
          assert.equal((await c.load(second.view.orderId)).status, "pending");
          assert.equal(
            (
              await c.prisma.wallet.findUniqueOrThrow({
                where: { userId: c.users[0].id },
              })
            ).diamonds,
            330,
          );
          assert.equal(
            await c.prisma.ledgerEntry.count({
              where: { userId: c.users[0].id },
            }),
            1,
          );
        }),
    );
    await t.test(
      "genuinely signed mismatched or revoked payloads leave order, payment and wallet untouched",
      () =>
        scenario(async (c) => {
          const order = await c.create();
          for (const change of [
            { bundleId: "com.other.app" },
            { environment: "Production" },
            { productId: "lumio.diamonds.6" },
            { transactionId: "999" },
            { appAccountToken: randomUUID() },
            { revocationDate: Date.now() },
            { quantity: 2 },
            { inAppOwnershipType: "FAMILY_SHARED" },
            { type: "Auto-Renewable Subscription" },
          ]) {
            c.setUpstream(async () =>
              Response.json({
                signedTransactionInfo: certificates.sign({
                  ...order.payload,
                  ...change,
                }),
              }),
            );
            assert.equal(
              (await c.post("/commerce/orders/apple", order.confirmation))
                .status,
              400,
            );
            await c.assertUnpaid(order.view.orderId);
          }
        }),
    );
    await t.test(
      "bad signature and upstream failures can be retried without intermediate credit",
      () =>
        scenario(async (c) => {
          const order = await c.create();
          const signed = certificates.sign(order.payload).split(".");
          signed[1] = Buffer.from(
            JSON.stringify({ ...order.payload, productId: "tampered" }),
          ).toString("base64url");
          for (const [status, factory] of [
            [
              400,
              async () =>
                Response.json({ signedTransactionInfo: signed.join(".") }),
            ],
            [400, async () => new Response("", { status: 404 })],
            [503, async () => new Response("", { status: 429 })],
            [503, async () => new Response("", { status: 500 })],
            [
              503,
              async () => {
                throw new Error("test network failure");
              },
            ],
          ] as const) {
            c.setUpstream(factory);
            assert.equal(
              (await c.post("/commerce/orders/apple", order.confirmation))
                .status,
              status,
            );
            await c.assertUnpaid(order.view.orderId);
          }
          c.setUpstream(async () =>
            Response.json({
              signedTransactionInfo: certificates.sign(order.payload),
            }),
          );
          assert.equal(
            (await c.post("/commerce/orders/apple", order.confirmation)).status,
            201,
          );
        }),
    );
    await t.test(
      "order binding and cancellation are rechecked after external verification",
      () =>
        scenario(async (c) => {
          const first = await c.create();
          c.setUpstream(async () => {
            await c.prisma.payment.update({
              where: { orderId: first.view.orderId },
              data: { appAccountToken: randomUUID() },
            });
            return Response.json({
              signedTransactionInfo: certificates.sign(first.payload),
            });
          });
          assert.equal(
            (await c.post("/commerce/orders/apple", first.confirmation)).status,
            409,
          );
          await c.assertUnpaid(first.view.orderId);
          const second = await c.create();
          c.setUpstream(async () => {
            await c.prisma.order.update({
              where: { id: second.view.orderId },
              data: { status: "cancelled" },
            });
            return Response.json({
              signedTransactionInfo: certificates.sign(second.payload),
            });
          });
          assert.equal(
            (await c.post("/commerce/orders/apple", second.confirmation))
              .status,
            409,
          );
          assert.equal((await c.load(second.view.orderId)).status, "cancelled");
          assert.equal(
            await c.prisma.ledgerEntry.count({
              where: { userId: c.users[0].id },
            }),
            0,
          );
        }),
    );
  },
);
