import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import {
  CurrencyKind,
  MembershipTier,
  PoolStatus,
  PoolTier,
  PrismaClient,
  Rarity,
} from "@prisma/client";

import type { PrismaService } from "../prisma/prisma.service";
import { GachaService } from "./gacha.service";

const RUN_POSTGRES_INTEGRATION =
  process.env.RUN_PG_INTEGRATION === "1" && Boolean(process.env.DATABASE_URL);
const prisma = new PrismaClient();

type FixtureConfig = {
  itemStocks?: number[];
  rates?: number[];
  rarities?: Rarity[];
  price?: number;
  currency?: CurrencyKind;
  tier?: PoolTier;
  pityEvery?: number | null;
  initialDiamonds?: number;
  membershipTier?: MembershipTier;
};

type Fixture = {
  service: GachaService;
  userId: string;
  poolId: string;
  versionId: string;
  createUser: (diamonds?: number) => Promise<string>;
  cleanup: () => Promise<void>;
};

async function createFixture(config: FixtureConfig = {}): Promise<Fixture> {
  const suffix = randomUUID().replaceAll("-", "");
  const userIds: string[] = [];
  const productIds: string[] = [];
  const creatorId = `it_creator_${suffix}`;
  const poolId = `it_pool_${suffix}`;
  const versionId = `it_version_${suffix}`;
  const itemStocks = config.itemStocks ?? [20, 20];
  const rates = config.rates ?? itemStocks.map(() => 1 / itemStocks.length);
  const rarities = config.rarities ?? itemStocks.map(() => Rarity.normal);

  assert.equal(rates.length, itemStocks.length);
  assert.equal(rarities.length, itemStocks.length);
  assert.ok(Math.abs(rates.reduce((sum, rate) => sum + rate, 0) - 1) < 1e-9);

  const createUser = async (diamonds = config.initialDiamonds ?? 1_000) => {
    const user = await prisma.user.create({
      data: {
        nickname: `integration-${suffix.slice(0, 8)}`,
        wallet: { create: { diamonds } },
        ...(config.membershipTier
          ? {
              membership: {
                create: {
                  tier: config.membershipTier,
                  expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1_000),
                },
              },
            }
          : {}),
      },
    });
    userIds.push(user.id);
    return user.id;
  };

  const userId = await createUser();
  await prisma.creator.create({
    data: {
      id: creatorId,
      displayName: `Integration ${suffix.slice(0, 6)}`,
      shopName: "Integration shop",
    },
  });
  await prisma.pool.create({
    data: {
      id: poolId,
      title: "Integration pool",
      tier: config.tier ?? PoolTier.standard,
      shopName: "Integration shop",
      creatorId,
      coverUrl: "https://example.test/pool.jpg",
      unitPriceAmount: config.price ?? 10,
      unitPriceCcy: config.currency ?? CurrencyKind.diamond,
      status: PoolStatus.live,
      collectionTotal: itemStocks.length,
    },
  });
  await prisma.poolVersion.create({
    data: {
      id: versionId,
      poolId,
      version: 1,
      pityEvery: config.pityEvery ?? null,
      duplicatePolicy: "keep",
      isCurrent: true,
    },
  });

  for (const [index, stock] of itemStocks.entries()) {
    const productId = `it_product_${suffix}_${index}`;
    productIds.push(productId);
    await prisma.product.create({
      data: {
        id: productId,
        title: `Integration item ${index}`,
        category: "avatar",
        deliveryType: "image",
        coverUrl: `https://example.test/item-${index}.jpg`,
      },
    });
    await prisma.poolItem.create({
      data: {
        id: `it_item_${suffix}_${index}`,
        versionId,
        productId,
        name: `Integration item ${index}`,
        rarity: rarities[index]!,
        rate: rates[index]!,
        totalStock: Math.max(stock, 20),
        remainingStock: stock,
        thumbUrl: `https://example.test/item-${index}.jpg`,
      },
    });
  }

  return {
    service: new GachaService(prisma as unknown as PrismaService),
    userId,
    poolId,
    versionId,
    createUser,
    async cleanup() {
      await prisma.$transaction(async (tx) => {
        await tx.entitlement.deleteMany({ where: { userId: { in: userIds } } });
        await tx.gachaDrawResult.deleteMany({
          where: { draw: { userId: { in: userIds } } },
        });
        await tx.gachaDraw.deleteMany({ where: { userId: { in: userIds } } });
        await tx.owned.deleteMany({ where: { userId: { in: userIds } } });
        await tx.userPoolProgress.deleteMany({
          where: { userId: { in: userIds } },
        });
        await tx.ledgerEntry.deleteMany({ where: { userId: { in: userIds } } });
        await tx.membership.deleteMany({ where: { userId: { in: userIds } } });
        await tx.wallet.deleteMany({ where: { userId: { in: userIds } } });
        await tx.user.deleteMany({ where: { id: { in: userIds } } });
        await tx.poolItem.deleteMany({ where: { versionId } });
        await tx.poolVersion.delete({ where: { id: versionId } });
        await tx.pool.delete({ where: { id: poolId } });
        await tx.product.deleteMany({ where: { id: { in: productIds } } });
        await tx.creator.delete({ where: { id: creatorId } });
      });
    },
  };
}

function drawRequest(fixture: Fixture, idempotencyKey: string, mode: "single" | "five" | "box") {
  return {
    poolId: fixture.poolId,
    poolVersionId: fixture.versionId,
    mode,
    idempotencyKey,
  };
}

test("PostgreSQL: same idempotency key charges once and replays one receipt", { skip: !RUN_POSTGRES_INTEGRATION }, async (t) => {
  const fixture = await createFixture();
  t.after(fixture.cleanup);
  const request = drawRequest(fixture, `idem_${randomUUID()}`, "single");

  const [first, second] = await Promise.all([
    fixture.service.draw(fixture.userId, request),
    fixture.service.draw(fixture.userId, request),
  ]);

  assert.equal(first.draw.id, second.draw.id);
  assert.deepEqual(first, second);
  assert.equal((await prisma.wallet.findUniqueOrThrow({ where: { userId: fixture.userId } })).diamonds, 990);
  assert.equal(await prisma.gachaDraw.count({ where: { userId: fixture.userId } }), 1);
  assert.equal(await prisma.ledgerEntry.count({ where: { userId: fixture.userId } }), 1);
});

test("PostgreSQL: progress lookup reports zero before any draw and matches the receipt after", { skip: !RUN_POSTGRES_INTEGRATION }, async (t) => {
  const fixture = await createFixture({ itemStocks: [20, 20], rates: [0.5, 0.5] });
  t.after(fixture.cleanup);

  const before = await fixture.service.getProgress(fixture.userId, fixture.poolId);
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
  const after = await fixture.service.getProgress(fixture.userId, fixture.poolId);

  assert.deepEqual(after, receipt.progress);
  assert.equal(after.collectedCount, 1);
  // 只读查询不得凭空建进度行。
  assert.equal(await prisma.userPoolProgress.count({ where: { userId: fixture.userId } }), 1);
});

test("PostgreSQL: concurrent final-stock draws cannot oversell", { skip: !RUN_POSTGRES_INTEGRATION }, async (t) => {
  const fixture = await createFixture({ itemStocks: [1], rates: [1] });
  t.after(fixture.cleanup);
  const secondUserId = await fixture.createUser();

  const results = await Promise.allSettled([
    fixture.service.draw(fixture.userId, drawRequest(fixture, `stock_a_${randomUUID()}`, "single")),
    fixture.service.draw(secondUserId, drawRequest(fixture, `stock_b_${randomUUID()}`, "single")),
  ]);

  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(results.filter((result) => result.status === "rejected").length, 1);
  assert.equal((await prisma.poolItem.findFirstOrThrow({ where: { versionId: fixture.versionId } })).remainingStock, 0);
  assert.equal(await prisma.gachaDraw.count({ where: { poolId: fixture.poolId } }), 1);
});

test("PostgreSQL: an insufficient wallet rolls back stock and records", { skip: !RUN_POSTGRES_INTEGRATION }, async (t) => {
  const fixture = await createFixture({ initialDiamonds: 0, itemStocks: [1], rates: [1] });
  t.after(fixture.cleanup);

  await assert.rejects(
    fixture.service.draw(fixture.userId, drawRequest(fixture, `balance_${randomUUID()}`, "single")),
    /钱包余额不足/,
  );

  assert.equal((await prisma.poolItem.findFirstOrThrow({ where: { versionId: fixture.versionId } })).remainingStock, 1);
  assert.equal(await prisma.gachaDraw.count({ where: { userId: fixture.userId } }), 0);
  assert.equal(await prisma.ledgerEntry.count({ where: { userId: fixture.userId } }), 0);
});

test("PostgreSQL: pity forces the next rare result and box clears pity", { skip: !RUN_POSTGRES_INTEGRATION }, async (t) => {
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
    where: { userId_poolVersionId: { userId: fixture.userId, poolVersionId: fixture.versionId } },
    data: { pity: 17 },
  });
  const box = await fixture.service.draw(
    fixture.userId,
    drawRequest(fixture, `box_${randomUUID()}`, "box"),
  );
  assert.equal(box.draw.results.length, 2);
  assert.equal(box.progress.pity, 0);
});

test("PostgreSQL: daily free draw consumes one Shanghai-day membership quota", { skip: !RUN_POSTGRES_INTEGRATION }, async (t) => {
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
  assert.equal((await prisma.membership.findUniqueOrThrow({ where: { userId: fixture.userId } })).dailyUsed, 1);
});

test.after(async () => {
  if (RUN_POSTGRES_INTEGRATION) await prisma.$disconnect();
});
