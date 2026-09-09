-- CreateEnum
CREATE TYPE "WatermarkReviewStatus" AS ENUM ('pending', 'approved', 'rejected', 'withdrawn');

-- CreateTable
CREATE TABLE "WatermarkReview" (
    "id" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "sourceRevisionId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "status" "WatermarkReviewStatus" NOT NULL DEFAULT 'pending',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "reason" TEXT NOT NULL DEFAULT '',
    "lastRequestId" TEXT,
    "lastRequestHash" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WatermarkReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WatermarkReview_sourceRevisionId_key" ON "WatermarkReview"("sourceRevisionId");

-- CreateIndex
CREATE INDEX "WatermarkReview_userId_createdAt_id_idx" ON "WatermarkReview"("userId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "WatermarkReview_status_createdAt_id_idx" ON "WatermarkReview"("status", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "WatermarkReview_sourceRevisionId_userId_key" ON "WatermarkReview"("sourceRevisionId", "userId");

-- AddForeignKey
ALTER TABLE "WatermarkReview" ADD CONSTRAINT "WatermarkReview_sourceRevisionId_userId_fkey" FOREIGN KEY ("sourceRevisionId", "userId") REFERENCES "WatermarkDraftRevision"("id", "userId") ON DELETE RESTRICT ON UPDATE CASCADE;
