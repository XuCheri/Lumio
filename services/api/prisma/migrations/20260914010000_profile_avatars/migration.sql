CREATE TYPE "ProfileAvatarStatus" AS ENUM ('pending', 'ready', 'failed');
CREATE TABLE "ProfileAvatar" (
  "id" UUID NOT NULL,
  "userId" TEXT NOT NULL,
  "status" "ProfileAvatarStatus" NOT NULL DEFAULT 'pending',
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
  CONSTRAINT "ProfileAvatar_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProfileAvatar_dimensions_check" CHECK ("width" = 512 AND "height" = 512),
  CONSTRAINT "ProfileAvatar_bytes_check" CHECK ("bytes" BETWEEN 1 AND 8388608),
  CONSTRAINT "ProfileAvatar_digest_check" CHECK ("sha256" ~ '^[0-9a-f]{64}$' AND "requestHash" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "ProfileAvatar_lease_check" CHECK (
    ("status" = 'pending' AND "leaseToken" IS NOT NULL AND "leaseUntil" IS NOT NULL) OR
    ("status" IN ('ready', 'failed') AND "leaseToken" IS NULL AND "leaseUntil" IS NULL)
  )
);
CREATE UNIQUE INDEX "ProfileAvatar_objectKey_key" ON "ProfileAvatar"("objectKey");
CREATE INDEX "ProfileAvatar_userId_createdAt_id_idx" ON "ProfileAvatar"("userId", "createdAt", "id");
CREATE INDEX "ProfileAvatar_status_leaseUntil_idx" ON "ProfileAvatar"("status", "leaseUntil");
ALTER TABLE "ProfileAvatar" ADD CONSTRAINT "ProfileAvatar_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
