CREATE TYPE "HomeAdImageStatus" AS ENUM ('pending', 'ready', 'failed');

CREATE TABLE "HomeAdImage" (
  "id" UUID NOT NULL,
  "adId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "status" "HomeAdImageStatus" NOT NULL DEFAULT 'pending',
  "requestHash" TEXT NOT NULL,
  "objectKey" TEXT NOT NULL,
  "sha256" TEXT NOT NULL,
  "bytes" INTEGER NOT NULL,
  "width" INTEGER NOT NULL,
  "height" INTEGER NOT NULL,
  "leaseToken" UUID,
  "leaseUntil" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "HomeAdImage_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "HomeAdImage_adId_check" CHECK (length("adId") = 36 AND "adId" ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'),
  CONSTRAINT "HomeAdImage_dimensions_check" CHECK ("width" BETWEEN 1 AND 2048 AND "height" BETWEEN 1 AND 2048),
  CONSTRAINT "HomeAdImage_bytes_check" CHECK ("bytes" BETWEEN 1 AND 8388608),
  CONSTRAINT "HomeAdImage_digest_check" CHECK ("sha256" ~ '^[0-9a-f]{64}$' AND "requestHash" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "HomeAdImage_lease_check" CHECK (
    ("status" = 'pending' AND "leaseToken" IS NOT NULL AND "leaseUntil" IS NOT NULL) OR
    ("status" IN ('ready', 'failed') AND "leaseToken" IS NULL AND "leaseUntil" IS NULL)
  )
);
CREATE UNIQUE INDEX "HomeAdImage_objectKey_key" ON "HomeAdImage"("objectKey");
CREATE INDEX "HomeAdImage_adId_createdAt_id_idx" ON "HomeAdImage"("adId", "createdAt", "id");
CREATE INDEX "HomeAdImage_status_leaseUntil_idx" ON "HomeAdImage"("status", "leaseUntil");
CREATE INDEX "HomeAdImage_actorId_idx" ON "HomeAdImage"("actorId");
ALTER TABLE "HomeAdImage" ADD CONSTRAINT "HomeAdImage_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "AdminAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
