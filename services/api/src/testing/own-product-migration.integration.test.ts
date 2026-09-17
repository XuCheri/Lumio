import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import { postgresIntegrationEnabled } from "./postgres";

const migration = "20260918030000_own_product_renders";
const productA = "10000000-0000-4000-8000-000000000001";
const productB = "10000000-0000-4000-8000-000000000002";
const reviewA = "20000000-0000-4000-8000-000000000001";
const reviewB = "20000000-0000-4000-8000-000000000002";
const versionA = "30000000-0000-4000-8000-000000000001";
const versionB = "30000000-0000-4000-8000-000000000002";
const jobA = "40000000-0000-4000-8000-000000000001";
const jobB = "40000000-0000-4000-8000-000000000002";
const tables = [
  "User",
  "WatermarkDraft",
  "WatermarkDraftRevision",
  "WatermarkReview",
  "WatermarkProduct",
  "WatermarkProductVersion",
  "WatermarkMaterial",
  "WatermarkDraftMaterial",
  "WatermarkRenderJob",
  "WatermarkRenderInput",
];

async function withLegacy(
  run: (
    p: PrismaClient,
    execute: (sql: string, succeeds?: boolean) => void,
    sql: string,
  ) => Promise<void>,
) {
  const schema = `product_migration_${randomUUID().replaceAll("-", "")}`;
  const url = new URL(process.env.TEST_DATABASE_URL!);
  url.searchParams.set("schema", schema);
  const p = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  const root = resolve(__dirname, "../.."),
    migrations = join(root, "prisma/migrations");
  const execute = (sql: string, succeeds = true) => {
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
    assert.ifError(result.error);
    if (succeeds) assert.equal(result.status, 0, result.stderr);
    else {
      assert.notEqual(result.status, 0);
      assert.match(
        result.stdout + result.stderr,
        /foreign key constraint|23503/i,
      );
    }
  };
  await p.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  try {
    execute(
      readdirSync(migrations)
        .filter((n) => /^\d/.test(n) && n < migration)
        .sort()
        .map((n) => readFileSync(join(migrations, n, "migration.sql"), "utf8"))
        .join("\n"),
    );
    execute(`
      INSERT INTO "User" (id,nickname,"updatedAt") VALUES ('a','作者A',NOW()),('b','作者B',NOW());
      INSERT INTO "WatermarkDraft" (id,"userId",title,recipe,"layerCount",revision,"updatedAt") VALUES
        ('da','a','作者A当前草稿','{"version":2}',1,2,NOW()),('db','b','作者B草稿','{"version":1}',1,1,NOW());
      INSERT INTO "WatermarkDraftRevision" (id,"draftId","userId",revision,"requestId","requestHash",title,status,recipe) VALUES
        ('a1','da','a',1,'a1','a1','A固定内容','draft','{"version":1}'),
        ('a2','da','a',2,'a2','a2','A当前内容','draft','{"version":2}'),
        ('b1','db','b',1,'b1','b1','B内容','draft','{"version":1}');
      INSERT INTO "WatermarkReview" (id,"userId","sourceRevisionId",description,"requestHash",status,"updatedAt") VALUES
        ('${reviewA}','a','a1','A审核','review-a','approved',NOW()),('${reviewB}','b','b1','B审核','review-b','approved',NOW());
      INSERT INTO "WatermarkProduct" (id,"draftId","userId",title,description,"updatedAt") VALUES
        ('${productA}','da','a','A商品','保留商品资料',NOW()),('${productB}','db','b','B商品','保留商品资料',NOW());
      INSERT INTO "WatermarkProductVersion" (id,"productId","reviewId",version,title,description) VALUES
        ('${versionA}','${productA}','${reviewA}',1,'A商品旧版','固定说明'),
        ('${versionB}','${productB}','${reviewB}',1,'B商品旧版','固定说明');
      INSERT INTO "WatermarkMaterial" (id,"userId",status,"inputSha256",sha256,bytes,width,height,"objectKey","updatedAt") VALUES
        ('ma','a','ready','a','a',10,20,30,'private/a',NOW()),('mb','b','ready','b','b',10,20,30,'private/b',NOW());
      INSERT INTO "WatermarkDraftMaterial" ("revisionId","materialId","userId") VALUES ('a1','ma','a'),('b1','mb','b');
      INSERT INTO "WatermarkRenderJob" (id,"userId","sourceRevisionId","inputMaterialId","slotValues","requestHash",width,height,status,"resultKey","resultSha256","resultBytes","updatedAt") VALUES
        ('${jobA}','a','a1','ma','{"text":"旧内容"}','old-a',20,30,'succeeded','result/a','old-sha',10,NOW()),
        ('${jobB}','b','b1','mb','{}','old-b',20,30,'failed',NULL,NULL,NULL,NOW());
      INSERT INTO "WatermarkRenderInput" ("jobId","materialId","userId") VALUES ('${jobA}','ma','a'),('${jobB}','mb','b');
    `);
    await run(
      p,
      execute,
      readFileSync(join(migrations, migration, "migration.sql"), "utf8"),
    );
  } finally {
    try {
      await p.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
    } finally {
      await p.$disconnect();
    }
  }
}

async function snapshot(p: PrismaClient) {
  const result: Record<string, Record<string, unknown>[]> = {};
  for (const table of tables)
    result[table] = await p.$queryRawUnsafe(
      `SELECT * FROM "${table}" ORDER BY 1,2`,
    );
  return result;
}
const foreignKey = (e: unknown) => (e as { code?: string }).code === "P2003";

test(
  "固定商品出图迁移保留旧版本和草稿任务；数据库拒绝版本/来源/作者错绑",
  {
    skip: !postgresIntegrationEnabled(),
    timeout: 60_000,
  },
  async () =>
    withLegacy(async (p, execute, sql) => {
      const before = await snapshot(p);
      execute(sql);
      // The release applies DDL before starting the API. Reconnect likewise;
      // PostgreSQL cannot reuse a cached SELECT * plan after adding columns.
      await p.$disconnect();
      const after = await snapshot(p);
      assert.deepEqual(
        after.WatermarkProductVersion!.map(
          ({ userId: _, sourceRevisionId: __, ...old }) => old,
        ),
        before.WatermarkProductVersion,
      );
      assert.deepEqual(
        after.WatermarkRenderJob!.map(({ productVersionId: _, ...old }) => old),
        before.WatermarkRenderJob,
      );
      for (const table of tables.filter(
        (t) => !["WatermarkProductVersion", "WatermarkRenderJob"].includes(t),
      ))
        assert.deepEqual(
          after[table],
          before[table],
          `${table} historical data changed`,
        );
      assert.deepEqual(
        after.WatermarkProductVersion!.map((v) => [
          v.id,
          v.sourceRevisionId,
          v.userId,
        ]),
        [
          [versionA, "a1", "a"],
          [versionB, "b1", "b"],
        ],
      );
      assert.ok(
        after.WatermarkRenderJob!.every((row) => row.productVersionId === null),
      );

      await assert.rejects(
        p.watermarkProductVersion.update({
          where: { id: versionA },
          data: { sourceRevisionId: "a2" },
        }),
        foreignKey,
      );
      await assert.rejects(
        p.watermarkProductVersion.update({
          where: { id: versionA },
          data: { productId: productB, version: 2 },
        }),
        foreignKey,
      );
      await assert.rejects(
        p.watermarkProductVersion.update({
          where: { id: versionA },
          data: { userId: "b" },
        }),
        foreignKey,
      );
      // The same author owns both revisions: ownership alone must not allow v1 to use v2.
      await assert.rejects(
        p.watermarkRenderJob.update({
          where: { id: jobA },
          data: { productVersionId: versionA, sourceRevisionId: "a2" },
        }),
        foreignKey,
      );
      await assert.rejects(
        p.watermarkRenderJob.update({
          where: { id: jobA },
          data: { productVersionId: versionB },
        }),
        foreignKey,
      );
      // Nullable product source does not weaken existing draft/base/input ownership.
      await assert.rejects(
        p.watermarkRenderJob.update({
          where: { id: jobA },
          data: { sourceRevisionId: "b1" },
        }),
        foreignKey,
      );
      await assert.rejects(
        p.watermarkRenderJob.update({
          where: { id: jobA },
          data: { inputMaterialId: "mb" },
        }),
        foreignKey,
      );
      await assert.rejects(
        p.watermarkRenderInput.create({
          data: { jobId: jobA, materialId: "mb", userId: "a" },
        }),
        foreignKey,
      );

      const trial = await p.watermarkRenderJob.create({
        data: {
          id: randomUUID(),
          userId: "a",
          sourceRevisionId: "a1",
          productVersionId: versionA,
          inputMaterialId: "ma",
          slotValues: {},
          requestHash: "valid-product-trial",
          width: 20,
          height: 30,
        },
      });
      assert.equal(trial.productVersionId, versionA);
      await assert.rejects(
        p.watermarkProductVersion.delete({ where: { id: versionA } }),
        foreignKey,
      );
      await assert.rejects(
        p.watermarkReview.update({
          where: { id: reviewA },
          data: { sourceRevisionId: "a2" },
        }),
        foreignKey,
      );
      assert.deepEqual(
        (await p.watermarkRenderJob.findUniqueOrThrow({ where: { id: jobA } }))
          .slotValues,
        { text: "旧内容" },
      );
    }),
);

test(
  "历史商品作者不一致时固定版本迁移整体回滚，原资料保留且可在核对修正后重试",
  {
    skip: !postgresIntegrationEnabled(),
    timeout: 60_000,
  },
  async () =>
    withLegacy(async (p, execute, sql) => {
      // This mismatch was permitted by the old independent single-column FKs.
      await p.$executeRaw`UPDATE "WatermarkProductVersion" SET "productId"=${productB}::uuid, version=2 WHERE id=${versionA}::uuid`;
      const before = await snapshot(p);
      execute(sql, false);
      assert.deepEqual(
        await snapshot(p),
        before,
        "a rejected migration must not rewrite data or leave new columns",
      );
      // Only reconcile this synthetic inconsistency; production migration never guesses ownership.
      await p.$executeRaw`UPDATE "WatermarkProductVersion" SET "productId"=${productA}::uuid, version=1 WHERE id=${versionA}::uuid`;
      execute(sql);
      await p.$disconnect();
      const version = await p.watermarkProductVersion.findUniqueOrThrow({
        where: { id: versionA },
      });
      assert.equal(version.userId, "a");
      assert.equal(version.sourceRevisionId, "a1");
      assert.equal(await p.watermarkRenderJob.count(), 2);
    }),
);
