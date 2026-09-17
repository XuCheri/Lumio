-- CreateTable
CREATE TABLE "WatermarkProduct" (
    "id" UUID NOT NULL,
    "draftId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WatermarkProduct_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WatermarkProductVersion" (
    "id" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "reviewId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WatermarkProductVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WatermarkProductReceipt" (
    "productId" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WatermarkProductReceipt_pkey" PRIMARY KEY ("productId","requestId")
);

-- CreateIndex
CREATE UNIQUE INDEX "WatermarkProduct_draftId_key" ON "WatermarkProduct"("draftId");

-- CreateIndex
CREATE INDEX "WatermarkProduct_status_createdAt_id_idx" ON "WatermarkProduct"("status", "createdAt", "id");

-- CreateIndex
CREATE INDEX "WatermarkProduct_userId_createdAt_id_idx" ON "WatermarkProduct"("userId", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "WatermarkProduct_draftId_userId_key" ON "WatermarkProduct"("draftId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "WatermarkProductVersion_reviewId_key" ON "WatermarkProductVersion"("reviewId");

-- CreateIndex
CREATE UNIQUE INDEX "WatermarkProductVersion_productId_version_key" ON "WatermarkProductVersion"("productId", "version");

-- AddForeignKey
ALTER TABLE "WatermarkProduct" ADD CONSTRAINT "WatermarkProduct_draftId_userId_fkey" FOREIGN KEY ("draftId", "userId") REFERENCES "WatermarkDraft"("id", "userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WatermarkProductVersion" ADD CONSTRAINT "WatermarkProductVersion_productId_fkey" FOREIGN KEY ("productId") REFERENCES "WatermarkProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WatermarkProductVersion" ADD CONSTRAINT "WatermarkProductVersion_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "WatermarkReview"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WatermarkProductReceipt" ADD CONSTRAINT "WatermarkProductReceipt_productId_fkey" FOREIGN KEY ("productId") REFERENCES "WatermarkProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
