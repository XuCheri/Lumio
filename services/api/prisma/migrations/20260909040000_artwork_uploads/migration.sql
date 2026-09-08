-- CreateEnum
CREATE TYPE "ArtworkUploadStatus" AS ENUM ('pending', 'ready', 'failed', 'discarded');

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "currentUploadId" TEXT,
ADD COLUMN     "mediaRevision" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "FileVariant" ADD COLUMN     "artworkUploadId" TEXT;

-- CreateTable
CREATE TABLE "ArtworkUpload" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "requestRevision" INTEGER NOT NULL,
    "status" "ArtworkUploadStatus" NOT NULL DEFAULT 'pending',
    "metadata" JSONB NOT NULL,
    "leaseToken" TEXT,
    "leaseUntil" TIMESTAMP(3),
    "errorCode" TEXT,
    "cleanupComplete" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ArtworkUpload_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ArtworkUpload_productId_createdAt_idx" ON "ArtworkUpload"("productId", "createdAt");

-- CreateIndex
CREATE INDEX "ArtworkUpload_status_leaseUntil_idx" ON "ArtworkUpload"("status", "leaseUntil");

-- CreateIndex
CREATE UNIQUE INDEX "ArtworkUpload_id_productId_key" ON "ArtworkUpload"("id", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "Product_currentUploadId_id_key" ON "Product"("currentUploadId", "id");

-- CreateIndex
CREATE INDEX "FileVariant_artworkUploadId_idx" ON "FileVariant"("artworkUploadId");

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_currentUploadId_id_fkey" FOREIGN KEY ("currentUploadId", "id") REFERENCES "ArtworkUpload"("id", "productId") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "FileVariant" ADD CONSTRAINT "FileVariant_artworkUploadId_productId_fkey" FOREIGN KEY ("artworkUploadId", "productId") REFERENCES "ArtworkUpload"("id", "productId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArtworkUpload" ADD CONSTRAINT "ArtworkUpload_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArtworkUpload" ADD CONSTRAINT "ArtworkUpload_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "AdminAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Product" ADD CONSTRAINT "Product_mediaRevision_nonnegative_check" CHECK ("mediaRevision" >= 0);
ALTER TABLE "ArtworkUpload" ADD CONSTRAINT "ArtworkUpload_requestRevision_nonnegative_check" CHECK ("requestRevision" >= 0);
ALTER TABLE "FileVariant" ADD CONSTRAINT "FileVariant_artwork_upload_kind_check"
  CHECK ("artworkUploadId" IS NULL OR ("entitlementId" IS NULL AND "kind" IN ('original_master', 'preview')));
