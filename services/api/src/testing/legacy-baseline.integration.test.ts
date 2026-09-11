import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

import { PrismaClient } from "@prisma/client";

import { postgresIntegrationEnabled } from "./postgres";

test(
  "旧库登记初始基线并执行后续迁移，保留余额、流水、藏品和订单",
  {
    skip: !postgresIntegrationEnabled(),
    timeout: 60_000,
  },
  async () => {
    // 只在显式专用测试库内创建随机 schema，结束后仅删除本测试的 schema。
    const schema = `baseline_${randomUUID().replaceAll("-", "")}`;
    const database = new URL(process.env.TEST_DATABASE_URL!);
    database.searchParams.set("schema", schema);
    const databaseUrl = database.toString();
    const prisma = new PrismaClient({
      datasources: { db: { url: databaseUrl } },
    });
    const root = resolve(__dirname, "../..");
    const cli = (args: string[], input?: string) => {
      const result = spawnSync(
        process.execPath,
        [require.resolve("prisma/build/index.js"), ...args],
        {
          cwd: root,
          env: { ...process.env, DATABASE_URL: databaseUrl },
          encoding: "utf8",
          input,
          timeout: 20_000,
        },
      );
      assert.equal(
        result.status,
        0,
        result.error?.message ?? result.stderr + result.stdout,
      );
    };
    await prisma.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
    try {
      cli([
        "db",
        "execute",
        "--url",
        databaseUrl,
        "--file",
        "prisma/migrations/20260818000000_init/migration.sql",
      ]);
      cli(
        ["db", "execute", "--url", databaseUrl, "--stdin"],
        `
      INSERT INTO "User" (id,nickname,"updatedAt") VALUES ('legacy-user','旧用户',NOW());
      INSERT INTO "Wallet" ("userId",diamonds,"gachaTickets","updatedAt") VALUES ('legacy-user',90,3,NOW());
      INSERT INTO "LedgerEntry" (id,"userId",kind,title,diamonds,tickets,"createdAt") VALUES
        ('credit','legacy-user','buyer_top_up','充值',100,3,'2026-08-01'),
        ('debit','legacy-user','gacha_draw_debit','抽取',-10,0,'2026-08-02');
      INSERT INTO "Creator" (id,"displayName","shopName") VALUES ('creator','画师','店铺');
      INSERT INTO "Product" (id,title,category,"deliveryType","commercialAllowed") VALUES ('legacy-product','旧作品','avatar','image',false);
      INSERT INTO "Pool" (id,title,"shopName","creatorId") VALUES
        ('pool','奖池','店铺','creator'), ('unversioned','旧奖池','店铺','creator');
      INSERT INTO "PoolVersion" (id,"poolId") VALUES ('version','pool');
      INSERT INTO "PoolItem" (id,"versionId",name,rate,"totalStock","remainingStock") VALUES ('item','version','作品',1,10,8);
      INSERT INTO "Owned" (id,"userId","itemId",count) VALUES ('owned','legacy-user','item',2);
      INSERT INTO "UserPoolProgress" (id,"userId","poolId","collectedCount",pity) VALUES
        ('progress','legacy-user','pool',1,2), ('compat-progress','legacy-user','unversioned',0,4);
      INSERT INTO "Order" (id,"userId",kind,"amountCny",status) VALUES ('order','legacy-user','recharge',600,'paid');
    `,
      );
      const history = await prisma.$queryRawUnsafe<{ count: bigint }[]>(
        `SELECT count(*) FROM information_schema.tables WHERE table_schema = '${schema}' AND table_name = '_prisma_migrations'`,
      );
      assert.equal(history[0]?.count, 0n);
      cli(["migrate", "resolve", "--applied", "20260818000000_init"]);
      cli([
        "db",
        "execute",
        "--url",
        databaseUrl,
        "--file",
        "prisma/migrations/20260818010000_gacha_core/migration.sql",
      ]);
      cli(["migrate", "resolve", "--applied", "20260818010000_gacha_core"]);
      cli(
        ["db", "execute", "--url", databaseUrl, "--stdin"],
        `
      INSERT INTO "Entitlement" (id,"userId","productId",title,"deliveryType",license,"thumbUrl","traceId","updatedAt")
        VALUES ('legacy-ent','legacy-user','legacy-product','旧作品','image','旧授权','','legacy-trace',NOW());
      INSERT INTO "FileVariant" (id,"productId",kind,"storageKey",mime,bytes)
        VALUES ('legacy-file','legacy-product','traced_original','legacy/traced.png','image/png',123);
    `,
      );
      cli(["migrate", "deploy"]);
      cli([
        "migrate",
        "diff",
        "--from-url",
        databaseUrl,
        "--to-schema-datamodel",
        "prisma/schema.prisma",
        "--exit-code",
      ]);

      assert.equal(
        (await prisma.user.findUniqueOrThrow({ where: { id: "legacy-user" } }))
          .nickname,
        "旧用户",
      );
      const wallet = await prisma.wallet.findUniqueOrThrow({
        where: { userId: "legacy-user" },
      });
      assert.deepEqual([wallet.diamonds, wallet.gachaTickets], [90, 3]);
      const entries = await prisma.ledgerEntry.findMany({
        orderBy: { createdAt: "asc" },
      });
      assert.deepEqual(
        entries.map((e) => [
          e.diamonds,
          e.balanceDiamonds,
          e.balanceTickets,
          e.idempotencyKey,
        ]),
        [
          [100, 100, 3, "legacy:credit"],
          [-10, 90, 3, "legacy:debit"],
        ],
      );
      assert.equal(
        (await prisma.owned.findUniqueOrThrow({ where: { id: "owned" } }))
          .count,
        2,
      );
      const progress = await prisma.userPoolProgress.findUniqueOrThrow({
        where: { id: "progress" },
      });
      assert.deepEqual(
        [progress.poolVersionId, progress.collectedCount, progress.pity],
        ["version", 1, 2],
      );
      const compat = await prisma.userPoolProgress.findUniqueOrThrow({
        where: { id: "compat-progress" },
      });
      assert.equal(compat.pity, 4);
      assert.equal(
        (
          await prisma.poolVersion.findUniqueOrThrow({
            where: { id: compat.poolVersionId },
          })
        ).poolId,
        "unversioned",
      );
      const order = await prisma.order.findUniqueOrThrow({
        where: { id: "order" },
      });
      assert.deepEqual(
        [order.skuId, order.amountCny, order.status],
        ["legacy", 600, "paid"],
      );
      const migrations = await prisma.$queryRawUnsafe<
        { migration_name: string }[]
      >(
        'SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name',
      );
      assert.deepEqual(
        migrations.map((row) => row.migration_name),
        readdirSync(resolve(root, "prisma/migrations"))
          .filter((name) => /^\d/.test(name))
          .sort(),
      );
      assert.equal(await prisma.watermarkRenderJob.count(), 0);
      assert.equal(await prisma.watermarkRenderInput.count(), 0);
      assert.equal(await prisma.watermarkReview.count(), 0);
      assert.equal(await prisma.watermarkDraft.count(), 0);
      assert.equal(await prisma.watermarkDraftRevision.count(), 0);
      assert.equal(await prisma.watermarkMaterial.count(), 0);
      assert.equal(await prisma.watermarkDraftMaterial.count(), 0);
      assert.equal(await prisma.poolDraft.count(), 0);
      const legacyFile = await prisma.fileVariant.findUniqueOrThrow({
        where: { id: "legacy-file" },
      });
      assert.deepEqual(
        [
          legacyFile.entitlementId,
          legacyFile.kind,
          legacyFile.storageKey,
          legacyFile.bytes,
        ],
        [null, "traced_original", "legacy/traced.png", 123],
      );
      assert.equal(
        (
          await prisma.entitlement.findUniqueOrThrow({
            where: { id: "legacy-ent" },
          })
        ).traceId,
        "legacy-trace",
      );
      const legacyProduct = await prisma.product.findFirstOrThrow();
      assert.equal(legacyProduct.mediaRevision, 0);
      assert.equal(legacyProduct.currentUploadId, null);
      assert.equal(await prisma.artworkUpload.count(), 0);
      assert.equal(legacyFile.artworkUploadId, null);
      assert.equal(legacyProduct.managementStatus, "legacy");
      assert.equal(legacyProduct.managementRevision, 1);
      assert.equal(legacyProduct.adminNotes, "");
      assert.equal(await prisma.productArtist.count(), 0);
      assert.equal(
        await prisma.pool.count({ where: { merchantId: { not: null } } }),
        0,
      );
      assert.equal(await prisma.merchantArtist.count(), 0);
      assert.equal(await prisma.merchant.count(), 0);
      assert.equal(await prisma.artist.count(), 0);
      assert.equal(
        (await prisma.creator.findUniqueOrThrow({ where: { id: "creator" } }))
          .displayName,
        "画师",
      );
      await assert.rejects(
        prisma.wallet.update({
          where: { userId: "legacy-user" },
          data: { diamonds: -1 },
        }),
      );
      await assert.rejects(
        prisma.user.delete({ where: { id: "legacy-user" } }),
      );
    } finally {
      await prisma.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
      await prisma.$disconnect();
    }
  },
);
