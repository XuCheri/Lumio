import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { requireTestDatabaseUrl } from "./postgres";

/** Synthetic catalog pools only; callers use their own isolated login fixture. */
export async function createPoolCollectionFixture(count = 21) {
  assert.ok(Number.isInteger(count) && count > 0 && count <= 1200);
  const prisma = new PrismaClient({
    datasources: {
      db: {
        url: requireTestDatabaseUrl(process.env.TEST_DATABASE_URL),
      },
    },
  });
  const prefix = `it_collections_${randomUUID()}`;
  const pools = Array.from({ length: count }, (_, index) => ({
    id: `${prefix}_${String(index).padStart(4, "0")}`,
    title: `收藏分页测试 ${index + 1}`,
  }));
  const ids = pools.map((pool) => pool.id);
  const cleanup = async () => {
    try {
      await prisma.$transaction(async (tx) => {
        await tx.userPoolFavorite.deleteMany({
          where: { poolId: { in: ids } },
        });
        await tx.userPoolHistory.deleteMany({ where: { poolId: { in: ids } } });
        await tx.poolItem.deleteMany({
          where: { version: { poolId: { in: ids } } },
        });
        await tx.pool.deleteMany({ where: { id: { in: ids } } });
        await tx.product.deleteMany({ where: { id: { in: ids } } });
      });
    } finally {
      await prisma.$disconnect();
    }
  };
  try {
    await prisma.$transaction(async (tx) => {
      await tx.pool.createMany({
        data: pools.map((pool) => ({
          ...pool,
          shopName: "收藏测试店",
          status: "live",
          unitPriceAmount: 10,
          collectionTotal: 1,
        })),
      });
      await tx.product.createMany({
        data: pools.map((pool) => ({
          id: pool.id,
          title: pool.title,
          category: "avatar",
          deliveryType: "image",
        })),
      });
      await tx.poolVersion.createMany({
        data: pools.map((pool) => ({
          id: pool.id,
          poolId: pool.id,
          isCurrent: true,
        })),
      });
      await tx.poolItem.createMany({
        data: pools.map((pool) => ({
          id: pool.id,
          versionId: pool.id,
          productId: pool.id,
          name: pool.title,
          rate: 1,
          totalStock: 10,
          remainingStock: 10,
        })),
      });
    });
    return { pools, ids, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
