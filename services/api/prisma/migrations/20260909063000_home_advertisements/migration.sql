CREATE TYPE "HomeAdPlacement" AS ENUM ('hero', 'promo_left', 'promo_right', 'promo_full');
CREATE TYPE "HomeAdStatus" AS ENUM ('draft', 'live', 'archived');
CREATE TYPE "HomeAdTarget" AS ENUM ('none', 'mall', 'watermark', 'membership', 'pool', 'artist', 'merchant');
CREATE TABLE "HomeAdvertisement" (
  "id" TEXT NOT NULL,
  "title" VARCHAR(80) NOT NULL,
  "subtitle" VARCHAR(120) NOT NULL DEFAULT '',
  "imageUrl" VARCHAR(2048) NOT NULL,
  "placement" "HomeAdPlacement" NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "targetKind" "HomeAdTarget" NOT NULL,
  "targetId" VARCHAR(128),
  "startsAt" TIMESTAMP(3),
  "endsAt" TIMESTAMP(3),
  "status" "HomeAdStatus" NOT NULL DEFAULT 'draft',
  "revision" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "HomeAdvertisement_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "HomeAdvertisement_status_placement_sortOrder_id_idx" ON "HomeAdvertisement"("status", "placement", "sortOrder", "id");
CREATE INDEX "HomeAdvertisement_createdAt_id_idx" ON "HomeAdvertisement"("createdAt", "id");
