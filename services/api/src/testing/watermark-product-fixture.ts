import type { PrismaClient } from "@prisma/client";

/** Scoped cleanup for synthetic authors; never clears unrelated product data. */
export async function cleanupWatermarkProducts(
  prisma: PrismaClient,
  userIds: string[],
) {
  const products = await prisma.watermarkProduct.findMany({
    where: { userId: { in: userIds } },
    select: { id: true },
  });
  const ids = products.map((row) => row.id);
  await prisma.adminAuditLog.deleteMany({
    where: {
      action: { startsWith: "watermark-product." },
      targetId: { in: ids },
    },
  });
  await prisma.watermarkProductReceipt.deleteMany({
    where: { productId: { in: ids } },
  });
  await prisma.watermarkProductVersion.deleteMany({
    where: { productId: { in: ids } },
  });
  await prisma.watermarkProduct.deleteMany({ where: { id: { in: ids } } });
}
