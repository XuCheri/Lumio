import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import test from "node:test";

import { PrismaClient } from "@prisma/client";

import { postgresIntegrationEnabled } from "./postgres";

test("真实 v1 旧模型先转换到首份迁移，保留金额、身份和关系状态", {
  skip: !postgresIntegrationEnabled(), timeout: 60_000,
}, async () => {
  const schema = `legacy_v1_${randomUUID().replaceAll("-", "")}`;
  const database = new URL(process.env.TEST_DATABASE_URL!);
  database.searchParams.set("schema", schema);
  const databaseUrl = database.toString();
  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  const root = resolve(__dirname, "../..");
  const cli = (args: string[], input?: string, expected = 0) => {
    const result = spawnSync(process.execPath, [require.resolve("prisma/build/index.js"), ...args], {
      cwd: root, env: { ...process.env, DATABASE_URL: databaseUrl },
      encoding: "utf8", input, timeout: 20_000,
    });
    assert.equal(result.status, expected, result.error?.message ?? result.stderr + result.stdout);
    return result;
  };
  await prisma.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  try {
    // 固定副本来自 79e8c34；不能用 migration.sql 冒充这个更早的线上模型。
    cli(["db", "push", "--schema", "prisma/legacy/schema-v1.prisma", "--skip-generate"]);
    cli(["db", "execute", "--url", databaseUrl, "--stdin"], `
      INSERT INTO "User" (id,nickname,"passwordHash","updatedAt") VALUES ('legacy-user','旧用户','hash-fixture',NOW());
      INSERT INTO "Wallet" ("userId",diamonds,"updatedAt") VALUES ('legacy-user',175,NOW());
      INSERT INTO "LedgerEntry" (id,"userId",kind,title,diamonds,"createdAt") VALUES
        ('1','legacy-user','topup','充值',200,'2026-08-01'),
        ('2','legacy-user','draw','单抽',-10,'2026-08-02'),
        ('3','legacy-user','box','端盒',-10,'2026-08-03'),
        ('4','legacy-user','member','会员',-10,'2026-08-04'),
        ('5','legacy-user','refund','退款',5,'2026-08-05');
      INSERT INTO "AuthIdentity" (id,"userId",provider,"providerUid") VALUES
        ('password-fixture','legacy-user','password','password-fixture'),
        ('wechat-fixture','legacy-user','wechat','wechat-fixture');
      INSERT INTO "Bond" (id,"userId",type,status,code) VALUES
        ('invitation','legacy-user','couple','pending','code-invitation'),
        ('active','legacy-user','bestie','bonded','code-active');
      INSERT INTO "Order" (id,"userId",kind,"amountCny",status) VALUES
        ('created','legacy-user','topup',600,'created'), ('canceled','legacy-user','membership',100,'canceled');
    `);
    const bridge = ["db", "execute", "--url", databaseUrl, "--file", "prisma/legacy/v1-to-init.sql"];
    const rejected = cli(bridge, undefined, 1);
    assert.match(rejected.stderr + rejected.stdout, /LEGACY_PASSWORD_IDENTITIES_REQUIRE_REVIEW/);
    // 拒绝转换后事务完整回滚，账号和旧身份仍在。
    const identities = await prisma.$queryRawUnsafe<{ provider: string }[]>(
      'SELECT provider::text FROM "AuthIdentity" WHERE id = \'password-fixture\'',
    );
    assert.equal(identities[0]?.provider, "password");
    await prisma.$executeRawUnsafe('DELETE FROM "AuthIdentity" WHERE id = \'password-fixture\'');
    cli(bridge);
    cli(["migrate", "resolve", "--applied", "20260818000000_init"]);
    cli(["migrate", "deploy"]);
    cli(["migrate", "diff", "--from-url", databaseUrl, "--to-schema-datamodel", "prisma/schema.prisma", "--exit-code"]);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: "legacy-user" } })).passwordHash, "hash-fixture");
    assert.equal((await prisma.wallet.findUniqueOrThrow({ where: { userId: "legacy-user" } })).diamonds, 175);
    const ledger = await prisma.ledgerEntry.findMany({ orderBy: { id: "asc" } });
    assert.deepEqual(ledger.map((e) => [e.kind, e.diamonds, e.balanceDiamonds]), [
      ["buyer_top_up", 200, 200], ["gacha_draw_debit", -10, 190],
      ["gacha_draw_debit", -10, 180], ["direct_purchase_debit", -10, 170], ["refund_credit", 5, 175],
    ]);
    assert.equal((await prisma.authIdentity.findUniqueOrThrow({ where: { id: "wechat-fixture" } })).provider, "wechat");
    assert.equal((await prisma.bond.findUniqueOrThrow({ where: { id: "invitation" } })).status, "invited");
    assert.equal((await prisma.bond.findUniqueOrThrow({ where: { id: "active" } })).status, "active");
    assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: "created" } })).status, "pending");
    assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: "canceled" } })).status, "cancelled");
    assert.equal(await prisma.refreshSession.count(), 0);
    assert.equal(await prisma.otpChallenge.count(), 0);
  } finally {
    await prisma.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
    await prisma.$disconnect();
  }
});
