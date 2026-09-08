-- Existing records remain legacy and cannot be rewritten through draft management.
CREATE TYPE "ProductManagementStatus" AS ENUM ('legacy', 'draft', 'archived');
ALTER TABLE "Product"
  ADD COLUMN "managementStatus" "ProductManagementStatus" NOT NULL DEFAULT 'legacy',
  ADD COLUMN "managementRevision" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "adminNotes" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "Product_managementStatus_createdAt_idx" ON "Product"("managementStatus", "createdAt");
