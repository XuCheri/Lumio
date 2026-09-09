import assert from "node:assert/strict";
import test from "node:test";

import { NotFoundException } from "@nestjs/common";
import { CatalogHome } from "@lumio/shared";

import { PrismaService } from "../prisma/prisma.service";
import type { CatalogPoolRecord } from "./catalog.mapper";
import { CatalogService } from "./catalog.service";

function poolRecord(): CatalogPoolRecord {
  const product = {
    id: "product-1",
    title: "潮光花影",
    category: "illustration",
    deliveryType: "image",
    coverUrl: "https://example.com/product.jpg",
    priceCny: 18,
    commercialAllowed: false,
  };
  const creator = {
    id: "creator-1",
    displayName: "织海",
    shopName: "潮声馆",
    avatarUrl: "https://example.com/avatar.jpg",
    model: "direct_signed",
    verified: true,
    followerCount: 100,
    rating: 4.9,
  };
  return {
    id: "pool-daily-free",
    title: "每日潮光",
    tier: "daily_free",
    shopName: creator.shopName,
    creatorId: creator.id,
    creator,
    coverUrl: "https://example.com/pool.jpg",
    unitPriceAmount: 0,
    unitPriceCcy: "gacha_ticket",
    status: "live",
    endsAt: null,
    collectionTotal: 1,
    favoriteCount: 0,
    soldCount: 10,
    boundOnly: false,
    versions: [
      {
        id: "pool-daily-free-v1",
        poolId: "pool-daily-free",
        version: 1,
        publishedAt: new Date("2026-01-01T00:00:00.000Z"),
        pityEvery: null,
        duplicatePolicy: "重复款保留并累计数量",
        isCurrent: true,
        items: [
          {
            id: "item-1",
            productId: product.id,
            name: "潮光花影",
            rarity: "rare",
            rate: 8,
            totalStock: 10,
            remainingStock: 8,
            thumbUrl: product.coverUrl,
            product,
          },
        ],
      },
    ],
  };
}

class FakePrisma {
  readonly record = poolRecord();
  poolFindManyArgs: unknown;
  poolFindFirstArgs: unknown;
  creatorFindManyArgs: unknown;
  missing = false;

  readonly pool = {
    findMany: async (args: unknown) => {
      this.poolFindManyArgs = args;
      return [this.record];
    },
    findFirst: async (args: unknown) => {
      this.poolFindFirstArgs = args;
      return this.missing ? null : this.record;
    },
  };

  readonly creator = {
    findMany: async (args: unknown) => {
      this.creatorFindManyArgs = args;
      return [this.record.creator];
    },
  };
}

test("目录 service 给所有公开查询附加状态、有效期和当前版本过滤", async () => {
  const fake = new FakePrisma();
  const service = new CatalogService(fake as unknown as PrismaService);
  const now = new Date("2026-08-18T00:00:00.000Z");

  const pools = await service.listPools(now);
  const creators = await service.listCreators(now);
  const detail = await service.getPool("pool-daily-free", now);

  assert.equal(pools.length, 1);
  assert.equal(creators.length, 1);
  assert.equal(detail.id, "pool-daily-free");

  const poolWhere = (
    fake.poolFindManyArgs as { where: Record<string, unknown> }
  ).where;
  assert.deepEqual(poolWhere.status, { in: ["live", "ending_soon"] });
  assert.deepEqual(poolWhere.AND, [
    { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
    { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
    { versions: { some: { isCurrent: true } } },
  ]);
  assert.deepEqual(
    (fake.creatorFindManyArgs as { where: Record<string, unknown> }).where,
    { id: { in: [fake.record.creatorId] } },
  );
  assert.equal(
    (fake.poolFindFirstArgs as { where: { id: string } }).where.id,
    "pool-daily-free",
  );
});

test("首页从同一份可用目录聚合每日池、商品和创作者", async () => {
  const service = new CatalogService(
    new FakePrisma() as unknown as PrismaService,
  );
  const home = await service.home(new Date("2026-08-18T00:00:00.000Z"));

  assert.equal(home.dailyFreePoolId, "pool-daily-free");
  assert.deepEqual(home.featuredPools, []);
  assert.equal(home.directPicks[0]?.id, "product-1");
  assert.equal(home.freshCreators[0]?.id, "creator-1");
  assert.equal(CatalogHome.safeParse(home).success, true);
});

test("不可用的奖池详情返回 404", async () => {
  const fake = new FakePrisma();
  fake.missing = true;
  const service = new CatalogService(fake as unknown as PrismaService);
  await assert.rejects(
    () => service.getPool("missing"),
    (error: unknown) => error instanceof NotFoundException,
  );
});
