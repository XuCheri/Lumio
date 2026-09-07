-- 旧迁移为历史订单回填 legacy；新订单必须显式提供 SKU，与 Prisma 模型一致。
-- 仅移除默认值，不修改任何已有订单的 skuId。
ALTER TABLE "Order" ALTER COLUMN "skuId" DROP DEFAULT;
