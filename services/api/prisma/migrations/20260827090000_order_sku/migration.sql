-- AlterTable
ALTER TABLE "Order" ADD COLUMN "skuId" TEXT NOT NULL DEFAULT 'legacy';

-- CreateIndex
CREATE INDEX "Order_skuId_idx" ON "Order"("skuId");
