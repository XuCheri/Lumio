import assert from "node:assert/strict";
import test from "node:test";

import {
  mapCatalogPool,
  normalizeItemRates,
  type CatalogItemRecord,
  type CatalogPoolRecord,
} from "./catalog.mapper";

const product = {
  id: "product-1",
  title: "潮光花影",
  category: "illustration",
  deliveryType: "image",
  coverUrl: "https://example.com/product.jpg",
  priceCny: 18,
  commercialAllowed: false,
};

function item(
  id: string,
  rate: number,
  remainingStock: number,
): CatalogItemRecord {
  return {
    id,
    productId: product.id,
    name: id,
    rarity: "normal",
    rate,
    totalStock: 10,
    remainingStock,
    thumbUrl: null,
    product,
  };
}

test("目录 mapper 只按在库正权重归一化，并把售罄概率置零", () => {
  const mapped = normalizeItemRates([
    item("item-a", 2, 3),
    item("item-b", 3, 8),
    item("item-sold-out", 100, 0),
    item("item-invalid", -5, 8),
  ]);

  assert.equal(mapped[0]?.rate, 0.4);
  assert.equal(mapped[1]?.rate, 0.6);
  assert.equal(mapped[2]?.rate, 0);
  assert.equal(mapped[3]?.rate, 0);
  assert.equal(
    mapped.reduce((sum, entry) => sum + entry.rate, 0),
    1,
  );
  assert.equal(mapped[0]?.thumbUrl, product.coverUrl);
});

test("奖池 mapper 只发布 isCurrent 的最高版本", () => {
  const creator = {
    id: "creator-1",
    displayName: "织海",
    shopName: "潮声馆",
    avatarUrl: null,
    model: "direct_signed",
    verified: true,
    followerCount: 10,
    rating: 4.9,
  };
  const pool: CatalogPoolRecord = {
    id: "pool-1",
    title: "潮光之盒",
    tier: "limited",
    shopName: creator.shopName,
    creatorId: creator.id,
    creator,
    coverUrl: "https://example.com/pool.jpg",
    unitPriceAmount: 12,
    unitPriceCcy: "diamond",
    status: "live",
    endsAt: null,
    collectionTotal: 2,
    favoriteCount: 20,
    soldCount: 30,
    boundOnly: false,
    versions: [
      {
        id: "pool-1-v1",
        poolId: "pool-1",
        version: 1,
        publishedAt: new Date("2026-01-01T00:00:00.000Z"),
        pityEvery: null,
        duplicatePolicy: null,
        isCurrent: false,
        items: [item("old", 1, 1)],
      },
      {
        id: "pool-1-v2",
        poolId: "pool-1",
        version: 2,
        publishedAt: new Date("2026-02-01T00:00:00.000Z"),
        pityEvery: 20,
        duplicatePolicy: "重复款保留并累计数量",
        isCurrent: true,
        items: [item("current", 1, 1)],
      },
    ],
  };

  const mapped = mapCatalogPool(pool);
  assert.equal(mapped?.currentVersion.id, "pool-1-v2");
  assert.equal(mapped?.currentVersion.items[0]?.id, "current");
  assert.equal(mapped?.endsAt, undefined);
});
