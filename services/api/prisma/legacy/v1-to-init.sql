-- 仅供恢复工具在精确匹配 79e8c34 历史模型且无迁移历史的数据库使用。
-- 原始 schema-v1.prisma 与第一份 migration.sql 并不相同；先原子转换，再登记基线。
BEGIN;

-- 密码登录使用 User.passwordHash。不能把未知旧 password 身份伪装为短信身份。
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "AuthIdentity" WHERE "provider"::text = 'password') THEN
    RAISE EXCEPTION 'LEGACY_PASSWORD_IDENTITIES_REQUIRE_REVIEW';
  END IF;
END $$;

CREATE TYPE "AuthProvider" AS ENUM ('phone_otp', 'apple', 'qq', 'wechat', 'guest');
ALTER TABLE "AuthIdentity" ALTER COLUMN "provider" TYPE "AuthProvider" USING "provider"::text::"AuthProvider";
DROP TYPE "AuthProviderKind";

CREATE TYPE "CurrencyKind" AS ENUM ('diamond', 'gacha_ticket', 'cny');
ALTER TABLE "Pool" ALTER COLUMN "unitPriceCcy" DROP DEFAULT;
ALTER TABLE "Pool" ALTER COLUMN "unitPriceCcy" TYPE "CurrencyKind" USING "unitPriceCcy"::text::"CurrencyKind";
ALTER TABLE "Pool" ALTER COLUMN "unitPriceCcy" SET DEFAULT 'diamond';
DROP TYPE "Currency";

CREATE TYPE "LedgerEntryType" AS ENUM ('buyer_top_up', 'direct_purchase_debit', 'gacha_draw_debit', 'platform_fee_credit', 'creator_pending_credit', 'refund_credit', 'settlement_paid');
ALTER TABLE "LedgerEntry" ALTER COLUMN "kind" TYPE "LedgerEntryType" USING (
  CASE "kind"::text
    WHEN 'topup' THEN 'buyer_top_up'
    WHEN 'draw' THEN 'gacha_draw_debit'
    WHEN 'box' THEN 'gacha_draw_debit'
    WHEN 'member' THEN 'direct_purchase_debit'
    WHEN 'refund' THEN 'refund_credit'
  END
)::"LedgerEntryType";
DROP TYPE "LedgerKind";

CREATE TYPE "RelationshipType" AS ENUM ('couple', 'bestie');
ALTER TABLE "Bond" ALTER COLUMN "type" TYPE "RelationshipType" USING "type"::text::"RelationshipType";
DROP TYPE "BondType";
CREATE TYPE "RelationshipStatus" AS ENUM ('invited', 'active', 'released');
ALTER TABLE "Bond" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Bond" ALTER COLUMN "status" TYPE "RelationshipStatus" USING (
  CASE "status"::text WHEN 'pending' THEN 'invited' WHEN 'bonded' THEN 'active' END
)::"RelationshipStatus";
ALTER TABLE "Bond" ALTER COLUMN "status" SET DEFAULT 'invited';
DROP TYPE "BondStatus";

ALTER TYPE "OrderStatus" RENAME TO "OrderStatus_legacy";
CREATE TYPE "OrderStatus" AS ENUM ('pending', 'paid', 'fulfilled', 'cancelled', 'refunding', 'refunded', 'failed');
ALTER TABLE "Order" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Order" ALTER COLUMN "status" TYPE "OrderStatus" USING (
  CASE "status"::text WHEN 'created' THEN 'pending' WHEN 'canceled' THEN 'cancelled' ELSE "status"::text END
)::"OrderStatus";
ALTER TABLE "Order" ALTER COLUMN "status" SET DEFAULT 'pending';
DROP TYPE "OrderStatus_legacy";

ALTER TYPE "PoolStatus" RENAME TO "PoolStatus_legacy";
CREATE TYPE "PoolStatus" AS ENUM ('draft', 'scheduled', 'live', 'ending_soon', 'ended');
ALTER TABLE "Pool" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Pool" ALTER COLUMN "status" TYPE "PoolStatus" USING "status"::text::"PoolStatus";
ALTER TABLE "Pool" ALTER COLUMN "status" SET DEFAULT 'draft';
DROP TYPE "PoolStatus_legacy";

CREATE TYPE "OtpScene" AS ENUM ('login', 'register', 'reset', 'bind');
CREATE TABLE "RefreshSession" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "replacedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RefreshSession_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "RefreshSession_tokenHash_key" ON "RefreshSession"("tokenHash");
CREATE INDEX "RefreshSession_userId_revokedAt_idx" ON "RefreshSession"("userId", "revokedAt");
CREATE INDEX "RefreshSession_expiresAt_idx" ON "RefreshSession"("expiresAt");
ALTER TABLE "RefreshSession" ADD CONSTRAINT "RefreshSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "OtpChallenge" (
  "id" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "scene" "OtpScene" NOT NULL,
  "codeHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "attemptCount" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "OtpChallenge_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "OtpChallenge_expiresAt_idx" ON "OtpChallenge"("expiresAt");
CREATE UNIQUE INDEX "OtpChallenge_phone_scene_key" ON "OtpChallenge"("phone", "scene");
COMMIT;
