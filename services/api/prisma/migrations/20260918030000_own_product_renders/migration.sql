BEGIN;
-- Preserve prior products and jobs. Pin every version to its existing approved
-- source/author; inconsistent historical ownership stops this migration.
ALTER TABLE "WatermarkProductVersion" ADD COLUMN "sourceRevisionId" TEXT,
  ADD COLUMN "userId" TEXT;
UPDATE "WatermarkProductVersion" v SET "sourceRevisionId" = r."sourceRevisionId", "userId" = r."userId"
  FROM "WatermarkReview" r WHERE r.id = v."reviewId";
ALTER TABLE "WatermarkProductVersion" ALTER COLUMN "sourceRevisionId" SET NOT NULL,
  ALTER COLUMN "userId" SET NOT NULL;
CREATE UNIQUE INDEX "WatermarkProduct_id_userId_key" ON "WatermarkProduct" (id, "userId");
CREATE UNIQUE INDEX "WatermarkReview_id_source_user_key" ON "WatermarkReview" (id, "sourceRevisionId", "userId");
CREATE UNIQUE INDEX "WatermarkProductVersion_id_source_user_key" ON "WatermarkProductVersion" (id, "sourceRevisionId", "userId");
CREATE UNIQUE INDEX "WatermarkProductVersion_review_source_user_key" ON "WatermarkProductVersion" ("reviewId", "sourceRevisionId", "userId");
ALTER TABLE "WatermarkProductVersion" DROP CONSTRAINT "WatermarkProductVersion_productId_fkey",
  DROP CONSTRAINT "WatermarkProductVersion_reviewId_fkey";
ALTER TABLE "WatermarkProductVersion" ADD CONSTRAINT "WatermarkProductVersion_productId_userId_fkey"
  FOREIGN KEY ("productId", "userId") REFERENCES "WatermarkProduct" (id, "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "WatermarkProductVersion" ADD CONSTRAINT "WatermarkProductVersion_review_source_user_fkey"
  FOREIGN KEY ("reviewId", "sourceRevisionId", "userId") REFERENCES "WatermarkReview" (id, "sourceRevisionId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "WatermarkRenderJob" ADD COLUMN "productVersionId" UUID;
CREATE INDEX "WatermarkRenderJob_productVersionId_idx" ON "WatermarkRenderJob" ("productVersionId");
ALTER TABLE "WatermarkRenderJob" ADD CONSTRAINT "WatermarkRenderJob_product_source_user_fkey"
  FOREIGN KEY ("productVersionId", "sourceRevisionId", "userId") REFERENCES "WatermarkProductVersion" (id, "sourceRevisionId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

COMMIT;
