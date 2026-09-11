import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import { postgresIntegrationEnabled } from "./postgres";

test(
  "支付交易号迁移保留历史证据；存在重复交易时拒绝迁移，核对后可重试",
  {
    skip: !postgresIntegrationEnabled(),
    timeout: 60_000,
  },
  async () => {
    const schema = `payment_migration_${randomUUID().replaceAll("-", "")}`;
    const url = new URL(process.env.TEST_DATABASE_URL!);
    url.searchParams.set("schema", schema);
    const prisma = new PrismaClient({
      datasources: { db: { url: url.toString() } },
    });
    const root = resolve(__dirname, "../..");
    const migrations = join(root, "prisma/migrations");
    const migration = "20260908030000_payment_transaction_unique";
    const execute = (sql: string, expectedSuccess = true) => {
      const result = spawnSync(
        process.execPath,
        [
          require.resolve("prisma/build/index.js"),
          "db",
          "execute",
          "--url",
          url.toString(),
          "--stdin",
        ],
        {
          cwd: root,
          env: { ...process.env, DATABASE_URL: url.toString() },
          input: sql,
          encoding: "utf8",
          timeout: 20_000,
        },
      );
      if (expectedSuccess)
        assert.equal(result.status, 0, result.error?.message ?? result.stderr);
      else {
        assert.notEqual(result.status, 0);
        assert.match(
          result.stderr + result.stdout,
          /Duplicate payment transactions require reconciliation/,
        );
      }
    };
    await prisma.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
    try {
      execute(
        readdirSync(migrations)
          .filter((name) => /^\d/.test(name) && name < migration)
          .sort()
          .map((name) =>
            readFileSync(join(migrations, name, "migration.sql"), "utf8"),
          )
          .join("\n"),
      );
      execute(`
      INSERT INTO "User" (id,nickname,"updatedAt") VALUES ('user','迁移测试',NOW());
      INSERT INTO "Wallet" ("userId",diamonds,"updatedAt") VALUES ('user',660,NOW());
      INSERT INTO "Order" (id,"userId",kind,"skuId","amountCny",status) VALUES
        ('first','user','topup','diamonds_30',30,'fulfilled'),
        ('second','user','topup','diamonds_30',30,'fulfilled');
      INSERT INTO "Payment" (id,"orderId",channel,"externalId",raw) VALUES
        ('first','first','apple_iap','test-duplicate','{"evidence":1}'),
        ('second','second','apple_iap','test-duplicate','{"evidence":2}');
    `);
      const legacyPaymentSelect = {
        id: true,
        orderId: true,
        channel: true,
        externalId: true,
        raw: true,
        createdAt: true,
      } as const;
      const before = await prisma.payment.findMany({
        orderBy: { id: "asc" },
        select: legacyPaymentSelect,
      });
      const sql = readFileSync(
        join(migrations, migration, "migration.sql"),
        "utf8",
      );
      execute(sql, false);
      assert.deepEqual(
        await prisma.payment.findMany({
          orderBy: { id: "asc" },
          select: legacyPaymentSelect,
        }),
        before,
      );
      assert.equal(
        (await prisma.wallet.findUniqueOrThrow({ where: { userId: "user" } }))
          .diamonds,
        660,
      );
      // 仅修改本测试构造的冲突，不在迁移脚本里自动改写真实支付证据。
      await prisma.payment.update({
        where: { id: "second" },
        data: { externalId: "test-distinct" },
        select: { id: true },
      });
      execute(sql);
      await assert.rejects(
        prisma.payment.update({
          where: { id: "second" },
          data: { externalId: "test-duplicate" },
          select: { id: true },
        }),
        (error: unknown) => (error as { code?: string }).code === "P2002",
      );
      assert.equal(
        await prisma.order.count({ where: { status: "fulfilled" } }),
        2,
      );
      assert.deepEqual(
        (
          await prisma.payment.findUniqueOrThrow({
            where: { id: "first" },
            select: { raw: true },
          })
        ).raw,
        { evidence: 1 },
      );
      assert.equal(
        (await prisma.wallet.findUniqueOrThrow({ where: { userId: "user" } }))
          .diamonds,
        660,
      );
    } finally {
      await prisma.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
      await prisma.$disconnect();
    }
  },
);

test(
  "Apple 购买绑定迁移不改写历史支付证据，只允许 Apple 渠道的唯一 UUID",
  { skip: !postgresIntegrationEnabled(), timeout: 60_000 },
  async () => {
    const schema = `apple_binding_${randomUUID().replaceAll("-", "")}`;
    const url = new URL(process.env.TEST_DATABASE_URL!);
    url.searchParams.set("schema", schema);
    const prisma = new PrismaClient({
      datasources: { db: { url: url.toString() } },
    });
    const root = resolve(__dirname, "../..");
    const migrations = join(root, "prisma/migrations");
    const migration = "20260912000000_apple_purchase_binding";
    const execute = (sql: string) => {
      const result = spawnSync(
        process.execPath,
        [
          require.resolve("prisma/build/index.js"),
          "db",
          "execute",
          "--url",
          url.toString(),
          "--stdin",
        ],
        {
          cwd: root,
          env: { ...process.env, DATABASE_URL: url.toString() },
          input: sql,
          encoding: "utf8",
          timeout: 20_000,
        },
      );
      assert.equal(result.status, 0, result.error?.message ?? result.stderr);
    };
    await prisma.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
    try {
      execute(
        readdirSync(migrations)
          .filter((name) => /^\d/.test(name) && name < migration)
          .sort()
          .map((name) =>
            readFileSync(join(migrations, name, "migration.sql"), "utf8"),
          )
          .join("\n"),
      );
      execute(`
      INSERT INTO "User" (id,nickname,"updatedAt") VALUES ('user','绑定迁移测试',NOW());
      INSERT INTO "Wallet" ("userId",diamonds,"updatedAt") VALUES ('user',330,NOW());
      INSERT INTO "Order" (id,"userId",kind,"skuId","amountCny",status) VALUES
        ('paid','user','topup','diamonds_30',30,'fulfilled'),
        ('pending','user','topup','diamonds_30',30,'pending');
      INSERT INTO "Payment" (id,"orderId",channel,"externalId",raw) VALUES
        ('paid','paid','apple_iap','old-apple-transaction','{"legacy":true}'),
        ('pending','pending','apple_iap',NULL,NULL);
    `);
      const before = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
        'SELECT * FROM "Payment" ORDER BY id',
      );
      execute(
        readFileSync(join(migrations, migration, "migration.sql"), "utf8"),
      );
      const after = await prisma.payment.findMany({ orderBy: { id: "asc" } });
      assert.ok(after.every((payment) => payment.appAccountToken === null));
      assert.deepEqual(
        after.map(({ appAccountToken: _, ...old }) => old),
        before,
      );
      assert.equal(
        (await prisma.wallet.findUniqueOrThrow({ where: { userId: "user" } }))
          .diamonds,
        330,
      );
      const token = randomUUID();
      await prisma.payment.update({
        where: { id: "pending" },
        data: { appAccountToken: token },
      });
      await assert.rejects(
        prisma.payment.update({
          where: { id: "paid" },
          data: { appAccountToken: token },
        }),
        (error: unknown) => (error as { code?: string }).code === "P2002",
      );
      await assert.rejects(
        prisma.payment.update({
          where: { id: "pending" },
          data: { channel: "alipay" },
        }),
      );
      assert.equal(
        (await prisma.payment.findUniqueOrThrow({ where: { id: "paid" } }))
          .appAccountToken,
        null,
      );
      assert.equal(
        (await prisma.order.findUniqueOrThrow({ where: { id: "paid" } }))
          .status,
        "fulfilled",
      );
    } finally {
      await prisma.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
      await prisma.$disconnect();
    }
  },
);
