import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  CurrencyKind,
  MembershipTier,
  PoolStatus,
  PoolTier,
  PrismaClient,
  Rarity,
} from "@prisma/client";
import type { PrismaService } from "../prisma/prisma.service";
import { GachaService } from "../gacha/gacha.service";

export type FixtureConfig = {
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

export type Fixture = {
  service: GachaService;
  userId: string;
  poolId: string;
  versionId: string;
  createUser: (diamonds?: number) => Promise<string>;
  cleanup: () => Promise<void>;
};

export async function createGachaFixture(
  prisma: PrismaClient,
  config: FixtureConfig = {},
): Promise<Fixture> {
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
        ...(diamonds > 0
          ? {
              ledger: {
                create: {
                  kind: "buyer_top_up",
                  title: "集成测试初始资金",
                  diamonds,
                  tickets: 0,
                  balanceDiamonds: diamonds,
                  balanceTickets: 0,
                  referenceType: "integration_fixture",
                  referenceId: `fixture_${suffix}`,
                  idempotencyKey: `fixture_${suffix}`,
                },
              },
            }
          : {}),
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
