ALTER TABLE "Pool" ADD COLUMN "sourceDraftId" UUID,
  ADD COLUMN "releaseRevision" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "startsAt" TIMESTAMP(3),
  ALTER COLUMN "creatorId" DROP NOT NULL;
ALTER TABLE "PoolVersion" ADD COLUMN "publication" JSONB,
  ADD COLUMN "draftRevision" INTEGER;
ALTER TABLE "PoolItem" ADD COLUMN "publication" JSONB,
  ADD COLUMN "artworkUploadId" TEXT;
ALTER TABLE "Entitlement" ADD COLUMN "artworkUploadId" TEXT;
CREATE UNIQUE INDEX "Pool_sourceDraftId_key" ON "Pool"("sourceDraftId");
CREATE UNIQUE INDEX "PoolVersion_poolId_draftRevision_key" ON "PoolVersion"("poolId", "draftRevision");
CREATE INDEX "PoolItem_artworkUploadId_idx" ON "PoolItem"("artworkUploadId");
CREATE INDEX "Entitlement_artworkUploadId_idx" ON "Entitlement"("artworkUploadId");
ALTER TABLE "Pool" ADD CONSTRAINT "Pool_sourceDraftId_fkey" FOREIGN KEY ("sourceDraftId") REFERENCES "PoolDraft"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PoolItem" ADD CONSTRAINT "PoolItem_artworkUploadId_productId_fkey" FOREIGN KEY ("artworkUploadId", "productId") REFERENCES "ArtworkUpload"("id", "productId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Entitlement" ADD CONSTRAINT "Entitlement_artworkUploadId_productId_fkey" FOREIGN KEY ("artworkUploadId", "productId") REFERENCES "ArtworkUpload"("id", "productId") ON DELETE RESTRICT ON UPDATE CASCADE;
