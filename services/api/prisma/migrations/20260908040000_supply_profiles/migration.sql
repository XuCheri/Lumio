-- 独立资料建档，不从 Creator 推测商家、自然人或签约关系。
CREATE TYPE "SupplyProfileStatus" AS ENUM ('active', 'archived');
CREATE TYPE "MerchantKind" AS ENUM ('self_operated', 'third_party');
CREATE TABLE "Merchant" (
  "id" TEXT NOT NULL,
  "displayName" VARCHAR(80) NOT NULL,
  "bio" VARCHAR(1000) NOT NULL DEFAULT '',
  "kind" "MerchantKind" NOT NULL,
  "status" "SupplyProfileStatus" NOT NULL DEFAULT 'active',
  "revision" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Merchant_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Artist" (
  "id" TEXT NOT NULL,
  "displayName" VARCHAR(80) NOT NULL,
  "bio" VARCHAR(1000) NOT NULL DEFAULT '',
  "status" "SupplyProfileStatus" NOT NULL DEFAULT 'active',
  "revision" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Artist_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Merchant_status_createdAt_idx" ON "Merchant"("status", "createdAt");
CREATE INDEX "Artist_status_createdAt_idx" ON "Artist"("status", "createdAt");
ALTER TABLE "AdminAuditLog" ADD COLUMN "details" JSONB;
