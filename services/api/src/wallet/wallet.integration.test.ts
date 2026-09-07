import "reflect-metadata";

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import test from "node:test";

import { ValidationPipe } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { Module } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";
import { LedgerPage, schema as sharedSchema } from "@lumio/shared";

import { PrismaModule } from "../prisma/prisma.module";
import { WalletModule } from "./wallet.module";
import { postgresIntegrationEnabled } from "../testing/postgres";

const RUN_POSTGRES_INTEGRATION = postgresIntegrationEnabled();
const ACCESS_SECRET = "wallet-postgres-integration-access-secret";
const REFRESH_SECRET = "wallet-postgres-integration-refresh-secret";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: true,
      load: [
        () => ({
          JWT_ACCESS_SECRET: ACCESS_SECRET,
          JWT_REFRESH_SECRET: REFRESH_SECRET,
          NODE_ENV: "development",
        }),
      ],
    }),
    PrismaModule,
    WalletModule,
  ],
})
class WalletIntegrationModule {}

type JsonResponse = {
  status: number;
  body: unknown;
};

async function json(response: Response): Promise<JsonResponse> {
  return {
    status: response.status,
    body: await response.json(),
  };
}

test(
  "PostgreSQL + HTTP: 钱包入账、账本分页和用户隔离保持一致",
  { skip: !RUN_POSTGRES_INTEGRATION },
  async () => {
    const prisma = new PrismaClient();
    const suffix = randomUUID().slice(0, 8);
    const [owner, other] = await Promise.all([
      prisma.user.create({ data: { nickname: `wallet-owner-${suffix}` } }),
      prisma.user.create({ data: { nickname: `wallet-other-${suffix}` } }),
    ]);
    const app = await NestFactory.create(WalletIntegrationModule, {
      logger: false,
    });

    try {
      app.setGlobalPrefix("api");
      app.useGlobalPipes(
        new ValidationPipe({
          forbidNonWhitelisted: true,
          transform: true,
          whitelist: true,
        }),
      );
      await app.listen(0, "127.0.0.1");

      const address = app.getHttpServer().address() as AddressInfo;
      const baseUrl = `http://127.0.0.1:${address.port}/api`;
      const jwt = app.get(JwtService);
      const ownerHeaders = {
        authorization: `Bearer ${jwt.sign({ sub: owner.id, typ: "access" })}`,
      };
      const otherHeaders = {
        authorization: `Bearer ${jwt.sign({ sub: other.id, typ: "access" })}`,
      };

      const anonymous = await fetch(`${baseUrl}/me/wallet`);
      assert.equal(anonymous.status, 401);

      const initial = await json(
        await fetch(`${baseUrl}/me/wallet`, { headers: ownerHeaders }),
      );
      assert.equal(initial.status, 200);
      assert.equal(sharedSchema.Wallet.safeParse(initial.body).success, true);
      assert.deepEqual(initial.body, {
        userId: owner.id,
        diamonds: 0,
        gachaTickets: 0,
        balanceCny: 0,
        updatedAt: (initial.body as { updatedAt: string }).updatedAt,
      });

      const grant = async (diamonds: number, title: string) =>
        json(
          await fetch(`${baseUrl}/me/wallet/dev-grant`, {
            method: "POST",
            headers: {
              ...ownerHeaders,
              "content-type": "application/json",
            },
            body: JSON.stringify({ diamonds, title }),
          }),
        );

      const first = await grant(330, "充值 ¥30（集成测试）");
      assert.equal(first.status, 201);
      assert.equal((first.body as { diamonds: number }).diamonds, 330);

      const [second, third] = await Promise.all([
        grant(60, "并发入账 A"),
        grant(90, "并发入账 B"),
      ]);
      assert.equal(second.status, 201);
      assert.equal(third.status, 201);

      const ownerWallet = await json(
        await fetch(`${baseUrl}/me/wallet`, { headers: ownerHeaders }),
      );
      assert.equal(ownerWallet.status, 200);
      assert.equal((ownerWallet.body as { diamonds: number }).diamonds, 480);

      const firstPage = await json(
        await fetch(`${baseUrl}/me/ledger?limit=2`, { headers: ownerHeaders }),
      );
      assert.equal(firstPage.status, 200);
      assert.equal(LedgerPage.safeParse(firstPage.body).success, true);
      const pageOne = firstPage.body as {
        items: Array<{ id: string; diamonds: number }>;
        nextCursor: string | null;
      };
      assert.equal(pageOne.items.length, 2);
      assert.ok(pageOne.nextCursor);

      const secondPage = await json(
        await fetch(
          `${baseUrl}/me/ledger?limit=2&cursor=${encodeURIComponent(pageOne.nextCursor!)}`,
          { headers: ownerHeaders },
        ),
      );
      assert.equal(secondPage.status, 200);
      const pageTwo = LedgerPage.parse(secondPage.body);
      assert.equal(pageTwo.items.length, 1);
      assert.equal(pageTwo.nextCursor, null);
      assert.equal(
        new Set([...pageOne.items, ...pageTwo.items].map((entry) => entry.id))
          .size,
        3,
      );
      assert.equal(
        [...pageOne.items, ...pageTwo.items].reduce(
          (sum, entry) => sum + entry.diamonds,
          0,
        ),
        480,
      );

      const otherWallet = await json(
        await fetch(`${baseUrl}/me/wallet`, { headers: otherHeaders }),
      );
      assert.equal(otherWallet.status, 200);
      assert.equal((otherWallet.body as { diamonds: number }).diamonds, 0);
      const otherLedger = await json(
        await fetch(`${baseUrl}/me/ledger`, { headers: otherHeaders }),
      );
      assert.deepEqual(otherLedger.body, { items: [], nextCursor: null });

      const persisted = await prisma.ledgerEntry.findMany({
        where: { userId: owner.id },
        orderBy: { createdAt: "asc" },
      });
      assert.equal(persisted.length, 3);
      assert.equal(persisted.at(-1)?.balanceDiamonds, 480);
      assert.equal(
        await prisma.ledgerEntry.count({ where: { userId: other.id } }),
        0,
      );

      const invalidLimit = await fetch(`${baseUrl}/me/ledger?limit=0`, {
        headers: ownerHeaders,
      });
      assert.equal(invalidLimit.status, 400);
      const spoofedUser = await fetch(`${baseUrl}/me/wallet/dev-grant`, {
        method: "POST",
        headers: {
          ...ownerHeaders,
          "content-type": "application/json",
        },
        body: JSON.stringify({ diamonds: 1, userId: other.id }),
      });
      assert.equal(spoofedUser.status, 400);
    } finally {
      await app.close();
      await prisma.ledgerEntry.deleteMany({
        where: { userId: { in: [owner.id, other.id] } },
      });
      await prisma.wallet.deleteMany({
        where: { userId: { in: [owner.id, other.id] } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: [owner.id, other.id] } },
      });
      await prisma.$disconnect();
    }
  },
);
