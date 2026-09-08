import assert from "node:assert/strict";
import test from "node:test";

import { OwnedAsset } from "@lumio/shared";

import { PrismaService } from "../prisma/prisma.service";
import { AssetsService } from "./assets.service";

class FakePrisma {
  findManyArgs: unknown;

  entitlement = {
    findMany: async (args: unknown): Promise<unknown[]> => {
      this.findManyArgs = args;
      return [];
    },
  };

  readonly owned = {
    findMany: async (args: unknown) => {
      this.findManyArgs = args;
      return [
        {
          id: "owned-1",
          userId: "user-1",
          itemId: "item-1",
          count: 2,
          acquiredAt: new Date("2026-08-18T00:00:00.000Z"),
          item: {
            id: "item-1",
            productId: "product-1",
            name: "潮光花影",
            rarity: "rare",
            rate: 0.2,
            totalStock: 10,
            remainingStock: 8,
            thumbUrl: null,
            product: {
              id: "product-1",
              title: "潮光花影",
              category: "illustration",
              deliveryType: "image",
              coverUrl: "https://example.com/product.jpg",
              priceCny: 18,
              commercialAllowed: false,
            },
          },
        },
      ];
    },
  };
}

test("资产 service 限定当前用户并关联 item/product 映射", async () => {
  const fake = new FakePrisma();
  const service = new AssetsService(fake as unknown as PrismaService);
  const assets = await service.listOwned("user-1");

  assert.deepEqual(fake.findManyArgs, {
    where: { userId: "user-1" },
    include: {
      item: {
        include: {
          product: {
            include: {
              artists: {
                orderBy: { position: "asc" },
                include: { artist: true },
              },
            },
          },
        },
      },
    },
    orderBy: [{ acquiredAt: "desc" }, { id: "desc" }],
  });
  assert.equal(assets[0]?.item.productId, "product-1");
  assert.equal(assets[0]?.item.thumbUrl, "https://example.com/product.jpg");
  assert.equal(assets[0]?.item.rate, 0.2);
  assert.equal(assets[0]?.acquiredAt, "2026-08-18T00:00:00.000Z");
  assert.equal(OwnedAsset.safeParse(assets[0]).success, true);
});

test("授权资产列表按获取时间倒序映射", async () => {
  const fake = new FakePrisma();
  fake.entitlement = {
    findMany: async (args: unknown) => {
      fake.findManyArgs = args;
      return [
        {
          id: "ent-1",
          userId: "user-1",
          productId: "product-1",
          title: "潮光花影",
          deliveryType: "image",
          license: "personal",
          artistsSnapshot: [],
          merchantSnapshot: null,
          thumbUrl: "https://example.com/ent.jpg",
          status: "verified",
          traceId: "trace-1",
          sha256: null,
          kind: "perpetual_unlimited",
          remainingUses: null,
          expiresAt: null,
          acquiredAt: new Date("2026-08-18T00:00:00.000Z"),
        },
      ];
    },
  };
  const service = new AssetsService(fake as unknown as PrismaService);
  const rows = await service.listEntitlements("user-1");
  assert.deepEqual(fake.findManyArgs, {
    where: { userId: "user-1" },
    orderBy: [{ acquiredAt: "desc" }, { id: "desc" }],
  });
  assert.equal(rows[0]?.id, "ent-1");
  assert.equal(rows[0]?.status, "verified");
  assert.equal(rows[0]?.acquiredAt, "2026-08-18T00:00:00.000Z");
});
