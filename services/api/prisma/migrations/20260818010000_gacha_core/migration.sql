-- CreateEnum
CREATE TYPE "DrawMode" AS ENUM ('single', 'five', 'box');

-- CreateEnum
CREATE TYPE "EntitlementKind" AS ENUM ('perpetual_unlimited', 'credit_pack', 'membership_included');

-- CreateEnum
CREATE TYPE "EntitlementStatus" AS ENUM ('verified', 'downloadable', 'downloaded', 'expired');

-- CreateEnum
CREATE TYPE "FileVariantKind" AS ENUM ('preview', 'watermarked_preview', 'original_master', 'traced_original', 'psd_package', 'live2d_package', 'license');

-- AlterTable: retain users as soft-deleted principals when financial or draw evidence exists.
ALTER TABLE "User" ADD COLUMN "deletedAt" TIMESTAMP(3);

-- AlterTable: enrich immutable ledger rows with their business reference, idempotency key,
-- and the balance observed immediately after the posting.
ALTER TABLE "LedgerEntry"
    ADD COLUMN "referenceType" TEXT,
    ADD COLUMN "referenceId" TEXT,
    ADD COLUMN "idempotencyKey" TEXT,
    ADD COLUMN "balanceDiamonds" INTEGER,
    ADD COLUMN "balanceTickets" INTEGER;

-- Existing rows predate request idempotency. Give each a stable migration-only identity and
-- reconstruct a best-effort running balance in ledger order rather than inventing one global value.
WITH "legacyBalances" AS (
    SELECT
        "id",
        SUM("diamonds") OVER (
            PARTITION BY "userId"
            ORDER BY "createdAt", "id"
            ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
        )::INTEGER AS "balanceDiamonds",
        SUM("tickets") OVER (
            PARTITION BY "userId"
            ORDER BY "createdAt", "id"
            ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
        )::INTEGER AS "balanceTickets"
    FROM "LedgerEntry"
)
UPDATE "LedgerEntry" AS "entry"
SET
    "referenceType" = 'legacy_ledger_entry',
    "referenceId" = "entry"."id",
    "idempotencyKey" = 'legacy:' || "entry"."id",
    "balanceDiamonds" = "legacyBalances"."balanceDiamonds",
    "balanceTickets" = "legacyBalances"."balanceTickets"
FROM "legacyBalances"
WHERE "legacyBalances"."id" = "entry"."id";

ALTER TABLE "LedgerEntry"
    ALTER COLUMN "referenceType" SET NOT NULL,
    ALTER COLUMN "referenceId" SET NOT NULL,
    ALTER COLUMN "idempotencyKey" SET NOT NULL,
    ALTER COLUMN "balanceDiamonds" SET NOT NULL,
    ALTER COLUMN "balanceTickets" SET NOT NULL;

-- AlterTable: progress is version-scoped. Start nullable so existing rows can be backfilled.
ALTER TABLE "UserPoolProgress" ADD COLUMN "poolVersionId" TEXT;

-- A legacy pool may have progress even though no PoolVersion was ever published. Create one
-- deterministic compatibility version so every existing progress row has a valid target.
INSERT INTO "PoolVersion" (
    "id",
    "poolId",
    "version",
    "publishedAt",
    "isCurrent"
)
SELECT
    'legacy_' || md5("progressPools"."poolId"),
    "progressPools"."poolId",
    1,
    CURRENT_TIMESTAMP,
    true
FROM (
    SELECT DISTINCT "poolId"
    FROM "UserPoolProgress"
) AS "progressPools"
WHERE NOT EXISTS (
    SELECT 1
    FROM "PoolVersion"
    WHERE "PoolVersion"."poolId" = "progressPools"."poolId"
);

-- Make the newest explicitly-current version win; when legacy data has no current version,
-- promote its newest version. This prepares the data for the partial unique index below.
WITH "rankedVersions" AS (
    SELECT
        "id",
        ROW_NUMBER() OVER (
            PARTITION BY "poolId"
            ORDER BY "isCurrent" DESC, "version" DESC, "publishedAt" DESC, "id" DESC
        ) AS "rank"
    FROM "PoolVersion"
)
UPDATE "PoolVersion" AS "version"
SET "isCurrent" = ("rankedVersions"."rank" = 1)
FROM "rankedVersions"
WHERE "rankedVersions"."id" = "version"."id"
  AND "version"."isCurrent" IS DISTINCT FROM ("rankedVersions"."rank" = 1);

UPDATE "UserPoolProgress" AS "progress"
SET "poolVersionId" = (
    SELECT "version"."id"
    FROM "PoolVersion" AS "version"
    WHERE "version"."poolId" = "progress"."poolId"
    ORDER BY "version"."isCurrent" DESC, "version"."version" DESC, "version"."publishedAt" DESC, "version"."id" DESC
    LIMIT 1
)
WHERE "progress"."poolVersionId" IS NULL;

ALTER TABLE "UserPoolProgress" ALTER COLUMN "poolVersionId" SET NOT NULL;

-- CreateTable
CREATE TABLE "GachaDraw" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "poolId" TEXT NOT NULL,
    "poolVersionId" TEXT NOT NULL,
    "mode" "DrawMode" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "chargedDiamonds" INTEGER NOT NULL DEFAULT 0,
    "chargedTickets" INTEGER NOT NULL DEFAULT 0,
    "walletAfterDiamonds" INTEGER NOT NULL,
    "walletAfterTickets" INTEGER NOT NULL,
    "progressCollectedCount" INTEGER NOT NULL,
    "progressPity" INTEGER NOT NULL,
    "remainingStockSnapshot" JSONB NOT NULL,
    "probabilitySnapshot" JSONB NOT NULL,
    "probabilitySnapshotHash" TEXT NOT NULL,
    "seedDigest" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GachaDraw_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GachaDrawResult" (
    "id" TEXT NOT NULL,
    "drawId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "itemId" TEXT NOT NULL,
    "nameSnapshot" TEXT NOT NULL,
    "raritySnapshot" "Rarity" NOT NULL,
    "thumbUrlSnapshot" TEXT,
    "duplicate" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "GachaDrawResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Entitlement" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "sourceDrawResultId" TEXT,
    "title" TEXT NOT NULL,
    "deliveryType" TEXT NOT NULL,
    "license" TEXT NOT NULL,
    "thumbUrl" TEXT NOT NULL,
    "status" "EntitlementStatus" NOT NULL DEFAULT 'verified',
    "traceId" TEXT NOT NULL,
    "sha256" TEXT,
    "kind" "EntitlementKind" NOT NULL DEFAULT 'perpetual_unlimited',
    "remainingUses" INTEGER,
    "expiresAt" TIMESTAMP(3),
    "flowVersionId" TEXT,
    "acquiredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Entitlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FileVariant" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "kind" "FileVariantKind" NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "sha256" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FileVariant_pkey" PRIMARY KEY ("id")
);

-- Replace pool-level progress uniqueness with version-level uniqueness.
DROP INDEX "UserPoolProgress_userId_poolId_key";

-- CreateIndex
CREATE UNIQUE INDEX "PoolVersion_id_poolId_key" ON "PoolVersion"("id", "poolId");

-- PostgreSQL partial uniqueness: historical versions may be false, but at most one version per
-- pool can be marked current. Prisma cannot express this predicate in schema.prisma.
CREATE UNIQUE INDEX "PoolVersion_one_current_per_pool_idx"
ON "PoolVersion"("poolId")
WHERE "isCurrent" = true;

-- CreateIndex
CREATE INDEX "LedgerEntry_referenceType_referenceId_idx" ON "LedgerEntry"("referenceType", "referenceId");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerEntry_userId_referenceType_idempotencyKey_key" ON "LedgerEntry"("userId", "referenceType", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "GachaDraw_userId_idempotencyKey_key" ON "GachaDraw"("userId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "GachaDraw_userId_createdAt_idx" ON "GachaDraw"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "GachaDraw_poolId_createdAt_idx" ON "GachaDraw"("poolId", "createdAt");

-- CreateIndex
CREATE INDEX "GachaDraw_poolVersionId_idx" ON "GachaDraw"("poolVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "GachaDrawResult_drawId_position_key" ON "GachaDrawResult"("drawId", "position");

-- CreateIndex
CREATE INDEX "GachaDrawResult_itemId_idx" ON "GachaDrawResult"("itemId");

-- CreateIndex
CREATE UNIQUE INDEX "UserPoolProgress_userId_poolVersionId_key" ON "UserPoolProgress"("userId", "poolVersionId");

-- CreateIndex
CREATE INDEX "UserPoolProgress_poolId_idx" ON "UserPoolProgress"("poolId");

-- CreateIndex
CREATE UNIQUE INDEX "Entitlement_sourceDrawResultId_key" ON "Entitlement"("sourceDrawResultId");

-- CreateIndex
CREATE UNIQUE INDEX "Entitlement_traceId_key" ON "Entitlement"("traceId");

-- CreateIndex
CREATE INDEX "Entitlement_userId_acquiredAt_idx" ON "Entitlement"("userId", "acquiredAt");

-- CreateIndex
CREATE INDEX "Entitlement_productId_idx" ON "Entitlement"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "FileVariant_storageKey_key" ON "FileVariant"("storageKey");

-- CreateIndex
CREATE INDEX "FileVariant_productId_kind_idx" ON "FileVariant"("productId", "kind");

-- CheckConstraint: monetary/inventory/progress state must never become negative.
ALTER TABLE "Wallet"
    ADD CONSTRAINT "Wallet_diamonds_nonnegative_check" CHECK ("diamonds" >= 0),
    ADD CONSTRAINT "Wallet_gachaTickets_nonnegative_check" CHECK ("gachaTickets" >= 0);

ALTER TABLE "PoolItem"
    ADD CONSTRAINT "PoolItem_totalStock_nonnegative_check" CHECK ("totalStock" >= 0),
    ADD CONSTRAINT "PoolItem_remainingStock_nonnegative_check" CHECK ("remainingStock" >= 0),
    ADD CONSTRAINT "PoolItem_remainingStock_lte_totalStock_check" CHECK ("remainingStock" <= "totalStock"),
    ADD CONSTRAINT "PoolItem_rate_positive_check" CHECK ("rate" > 0);

ALTER TABLE "Pool"
    ADD CONSTRAINT "Pool_unitPriceAmount_nonnegative_check" CHECK ("unitPriceAmount" >= 0),
    ADD CONSTRAINT "Pool_collectionTotal_nonnegative_check" CHECK ("collectionTotal" >= 0),
    ADD CONSTRAINT "Pool_favoriteCount_nonnegative_check" CHECK ("favoriteCount" >= 0),
    ADD CONSTRAINT "Pool_soldCount_nonnegative_check" CHECK ("soldCount" >= 0);

ALTER TABLE "Owned"
    ADD CONSTRAINT "Owned_count_positive_check" CHECK ("count" > 0);

ALTER TABLE "LedgerEntry"
    ADD CONSTRAINT "LedgerEntry_balanceDiamonds_nonnegative_check" CHECK ("balanceDiamonds" >= 0),
    ADD CONSTRAINT "LedgerEntry_balanceTickets_nonnegative_check" CHECK ("balanceTickets" >= 0);

ALTER TABLE "UserPoolProgress"
    ADD CONSTRAINT "UserPoolProgress_collectedCount_nonnegative_check" CHECK ("collectedCount" >= 0),
    ADD CONSTRAINT "UserPoolProgress_pity_nonnegative_check" CHECK ("pity" >= 0);

ALTER TABLE "GachaDraw"
    ADD CONSTRAINT "GachaDraw_quantity_positive_check" CHECK ("quantity" > 0),
    ADD CONSTRAINT "GachaDraw_chargedDiamonds_nonnegative_check" CHECK ("chargedDiamonds" >= 0),
    ADD CONSTRAINT "GachaDraw_chargedTickets_nonnegative_check" CHECK ("chargedTickets" >= 0),
    ADD CONSTRAINT "GachaDraw_walletAfterDiamonds_nonnegative_check" CHECK ("walletAfterDiamonds" >= 0),
    ADD CONSTRAINT "GachaDraw_walletAfterTickets_nonnegative_check" CHECK ("walletAfterTickets" >= 0),
    ADD CONSTRAINT "GachaDraw_progressCollectedCount_nonnegative_check" CHECK ("progressCollectedCount" >= 0),
    ADD CONSTRAINT "GachaDraw_progressPity_nonnegative_check" CHECK ("progressPity" >= 0);

ALTER TABLE "GachaDrawResult"
    ADD CONSTRAINT "GachaDrawResult_position_nonnegative_check" CHECK ("position" >= 0);

ALTER TABLE "Membership"
    ADD CONSTRAINT "Membership_dailyUsed_nonnegative_check" CHECK ("dailyUsed" >= 0);

ALTER TABLE "Entitlement"
    ADD CONSTRAINT "Entitlement_remainingUses_nonnegative_check" CHECK ("remainingUses" IS NULL OR "remainingUses" >= 0);

ALTER TABLE "FileVariant"
    ADD CONSTRAINT "FileVariant_bytes_nonnegative_check" CHECK ("bytes" >= 0),
    ADD CONSTRAINT "FileVariant_width_positive_check" CHECK ("width" IS NULL OR "width" > 0),
    ADD CONSTRAINT "FileVariant_height_positive_check" CHECK ("height" IS NULL OR "height" > 0);

-- Transaction evidence must survive business-object cleanup. Restrict hard deletion of its user.
ALTER TABLE "LedgerEntry" DROP CONSTRAINT "LedgerEntry_userId_fkey";

ALTER TABLE "LedgerEntry"
    ADD CONSTRAINT "LedgerEntry_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GachaDraw"
    ADD CONSTRAINT "GachaDraw_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GachaDraw"
    ADD CONSTRAINT "GachaDraw_poolId_fkey"
    FOREIGN KEY ("poolId") REFERENCES "Pool"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey: the composite key guarantees that poolVersionId belongs to poolId.
ALTER TABLE "GachaDraw"
    ADD CONSTRAINT "GachaDraw_poolVersionId_poolId_fkey"
    FOREIGN KEY ("poolVersionId", "poolId") REFERENCES "PoolVersion"("id", "poolId")
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GachaDrawResult"
    ADD CONSTRAINT "GachaDrawResult_drawId_fkey"
    FOREIGN KEY ("drawId") REFERENCES "GachaDraw"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GachaDrawResult"
    ADD CONSTRAINT "GachaDrawResult_itemId_fkey"
    FOREIGN KEY ("itemId") REFERENCES "PoolItem"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey: progress remains removable operational state, unlike draw evidence.
ALTER TABLE "UserPoolProgress"
    ADD CONSTRAINT "UserPoolProgress_poolVersionId_poolId_fkey"
    FOREIGN KEY ("poolVersionId", "poolId") REFERENCES "PoolVersion"("id", "poolId")
    ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Entitlement"
    ADD CONSTRAINT "Entitlement_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Entitlement"
    ADD CONSTRAINT "Entitlement_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES "Product"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Entitlement"
    ADD CONSTRAINT "Entitlement_sourceDrawResultId_fkey"
    FOREIGN KEY ("sourceDrawResultId") REFERENCES "GachaDrawResult"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FileVariant"
    ADD CONSTRAINT "FileVariant_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES "Product"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
