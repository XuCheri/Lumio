import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import {
  CurrencyKind,
  MembershipTier,
  PoolTier,
  PrismaClient,
  Rarity,
} from "@prisma/client";

import {
  createGachaFixture,
  type Fixture,
  type FixtureConfig,
} from "../testing/gacha-fixture";
import { postgresIntegrationEnabled } from "../testing/postgres";

const RUN_POSTGRES_INTEGRATION = postgresIntegrationEnabled();
const prisma = new PrismaClient();

const createFixture = (config: FixtureConfig = {}) =>
  createGachaFixture(prisma, config);

function drawRequest(
  fixture: Fixture,
  idempotencyKey: string,
  mode: "single" | "five" | "box",
) {
  return {
    poolId: fixture.poolId,
    poolVersionId: fixture.versionId,
    mode,
    idempotencyKey,
  };
}

test(
  "PostgreSQL: same idempotency key charges once and replays one receipt",
  { skip: !RUN_POSTGRES_INTEGRATION },
  async (t) => {
    const fixture = await createFixture();
    t.after(fixture.cleanup);
    const request = drawRequest(fixture, `idem_${randomUUID()}`, "single");

    const [first, second] = await Promise.all([
      fixture.service.draw(fixture.userId, request),
      fixture.service.draw(fixture.userId, request),
    ]);

    assert.equal(first.draw.id, second.draw.id);
    assert.deepEqual(first, second);
    assert.equal(
      (
        await prisma.wallet.findUniqueOrThrow({
          where: { userId: fixture.userId },
        })
      ).diamonds,
      990,
    );
    assert.equal(
      await prisma.gachaDraw.count({ where: { userId: fixture.userId } }),
      1,
    );
    assert.equal(
      await prisma.ledgerEntry.count({
        where: {
          userId: fixture.userId,
          referenceType: { not: "integration_fixture" },
        },
      }),
      1,
    );
  },
);

test(
  "PostgreSQL: progress lookup reports zero before any draw and matches the receipt after",
  { skip: !RUN_POSTGRES_INTEGRATION },
  async (t) => {
    const fixture = await createFixture({
      itemStocks: [20, 20],
      rates: [0.5, 0.5],
    });
    t.after(fixture.cleanup);

    const before = await fixture.service.getProgress(
      fixture.userId,
      fixture.poolId,
    );
    assert.deepEqual(before, {
      poolId: fixture.poolId,
      poolVersionId: fixture.versionId,
      collectedCount: 0,
      pity: 0,
    });

    const receipt = await fixture.service.draw(
      fixture.userId,
      drawRequest(fixture, `progress_${randomUUID()}`, "single"),
    );
    const after = await fixture.service.getProgress(
      fixture.userId,
      fixture.poolId,
    );

    assert.deepEqual(after, receipt.progress);
    assert.equal(after.collectedCount, 1);
    // 只读查询不得凭空建进度行。
    assert.equal(
      await prisma.userPoolProgress.count({
        where: { userId: fixture.userId },
      }),
      1,
    );
  },
);

test(
  "PostgreSQL: concurrent final-stock draws cannot oversell",
  { skip: !RUN_POSTGRES_INTEGRATION },
  async (t) => {
    const fixture = await createFixture({ itemStocks: [1], rates: [1] });
    t.after(fixture.cleanup);
    const secondUserId = await fixture.createUser();

    const results = await Promise.allSettled([
      fixture.service.draw(
        fixture.userId,
        drawRequest(fixture, `stock_a_${randomUUID()}`, "single"),
      ),
      fixture.service.draw(
        secondUserId,
        drawRequest(fixture, `stock_b_${randomUUID()}`, "single"),
      ),
    ]);

    assert.equal(
      results.filter((result) => result.status === "fulfilled").length,
      1,
    );
    assert.equal(
      results.filter((result) => result.status === "rejected").length,
      1,
    );
    assert.equal(
      (
        await prisma.poolItem.findFirstOrThrow({
          where: { versionId: fixture.versionId },
        })
      ).remainingStock,
      0,
    );
    assert.equal(
      await prisma.gachaDraw.count({ where: { poolId: fixture.poolId } }),
      1,
    );
  },
);

test(
  "PostgreSQL: an insufficient wallet rolls back stock and records",
  { skip: !RUN_POSTGRES_INTEGRATION },
  async (t) => {
    const fixture = await createFixture({
      initialDiamonds: 0,
      itemStocks: [1],
      rates: [1],
    });
    t.after(fixture.cleanup);

    await assert.rejects(
      fixture.service.draw(
        fixture.userId,
        drawRequest(fixture, `balance_${randomUUID()}`, "single"),
      ),
      /钱包余额不足/,
    );

    assert.equal(
      (
        await prisma.poolItem.findFirstOrThrow({
          where: { versionId: fixture.versionId },
        })
      ).remainingStock,
      1,
    );
    assert.equal(
      await prisma.gachaDraw.count({ where: { userId: fixture.userId } }),
      0,
    );
    assert.equal(
      await prisma.ledgerEntry.count({ where: { userId: fixture.userId } }),
      0,
    );
  },
);

test(
  "PostgreSQL: pity forces the next rare result and box clears pity",
  { skip: !RUN_POSTGRES_INTEGRATION },
  async (t) => {
    const fixture = await createFixture({
      itemStocks: [30, 30],
      rates: [0.99, 0.01],
      rarities: [Rarity.normal, Rarity.rare],
      pityEvery: 2,
    });
    t.after(fixture.cleanup);
    await prisma.userPoolProgress.create({
      data: {
        userId: fixture.userId,
        poolId: fixture.poolId,
        poolVersionId: fixture.versionId,
        pity: 1,
      },
    });

    const five = await fixture.service.draw(
      fixture.userId,
      drawRequest(fixture, `five_${randomUUID()}`, "five"),
    );
    assert.equal(five.draw.results.length, 5);
    assert.equal(five.draw.results[0]?.rarity, Rarity.rare);

    await prisma.userPoolProgress.update({
      where: {
        userId_poolVersionId: {
          userId: fixture.userId,
          poolVersionId: fixture.versionId,
        },
      },
      data: { pity: 17 },
    });
    const box = await fixture.service.draw(
      fixture.userId,
      drawRequest(fixture, `box_${randomUUID()}`, "box"),
    );
    assert.equal(box.draw.results.length, 2);
    assert.equal(box.progress.pity, 0);
  },
);

test(
  "PostgreSQL: daily free draw consumes one Shanghai-day membership quota",
  { skip: !RUN_POSTGRES_INTEGRATION },
  async (t) => {
    const fixture = await createFixture({
      itemStocks: [3],
      rates: [1],
      price: 0,
      currency: CurrencyKind.gacha_ticket,
      tier: PoolTier.daily_free,
      membershipTier: MembershipTier.monthly,
    });
    t.after(fixture.cleanup);

    const first = await fixture.service.draw(
      fixture.userId,
      drawRequest(fixture, `daily_a_${randomUUID()}`, "single"),
    );
    assert.equal(first.wallet.diamonds, 1_000);
    assert.equal(first.wallet.gachaTickets, 0);
    await assert.rejects(
      fixture.service.draw(
        fixture.userId,
        drawRequest(fixture, `daily_b_${randomUUID()}`, "single"),
      ),
      /今日免费扭蛋次数已用完/,
    );
    assert.equal(
      (
        await prisma.membership.findUniqueOrThrow({
          where: { userId: fixture.userId },
        })
      ).dailyUsed,
      1,
    );
  },
);

test.after(async () => {
  if (RUN_POSTGRES_INTEGRATION) await prisma.$disconnect();
});
