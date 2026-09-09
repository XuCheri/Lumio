-- CreateEnum
CREATE TYPE "WatermarkRenderStatus" AS ENUM ('queued', 'running', 'succeeded', 'failed', 'cancelled');

-- CreateTable
CREATE TABLE "WatermarkRenderJob" (
    "id" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "sourceRevisionId" TEXT NOT NULL,
    "inputMaterialId" TEXT NOT NULL,
    "slotValues" JSONB NOT NULL,
    "requestHash" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "status" "WatermarkRenderStatus" NOT NULL DEFAULT 'queued',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "retries" INTEGER NOT NULL DEFAULT 0,
    "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseToken" TEXT,
    "leaseUntil" TIMESTAMP(3),
    "workerId" TEXT,
    "completedLease" TEXT,
    "errorCode" TEXT NOT NULL DEFAULT '',
    "resultKey" TEXT,
    "resultSha256" TEXT,
    "resultBytes" INTEGER,
    "actionRequestId" TEXT,
    "actionRequestHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "WatermarkRenderJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WatermarkRenderInput" (
    "jobId" UUID NOT NULL,
    "materialId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "WatermarkRenderInput_pkey" PRIMARY KEY ("jobId","materialId")
);

-- CreateIndex
CREATE UNIQUE INDEX "WatermarkRenderJob_resultKey_key" ON "WatermarkRenderJob"("resultKey");

-- CreateIndex
CREATE INDEX "WatermarkRenderJob_status_availableAt_leaseUntil_idx" ON "WatermarkRenderJob"("status", "availableAt", "leaseUntil");

-- CreateIndex
CREATE INDEX "WatermarkRenderJob_userId_createdAt_id_idx" ON "WatermarkRenderJob"("userId", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "WatermarkRenderJob_id_userId_key" ON "WatermarkRenderJob"("id", "userId");

-- CreateIndex
CREATE INDEX "WatermarkRenderInput_materialId_userId_idx" ON "WatermarkRenderInput"("materialId", "userId");

-- AddForeignKey
ALTER TABLE "WatermarkRenderJob" ADD CONSTRAINT "WatermarkRenderJob_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WatermarkRenderJob" ADD CONSTRAINT "WatermarkRenderJob_sourceRevisionId_userId_fkey" FOREIGN KEY ("sourceRevisionId", "userId") REFERENCES "WatermarkDraftRevision"("id", "userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WatermarkRenderJob" ADD CONSTRAINT "WatermarkRenderJob_inputMaterialId_userId_fkey" FOREIGN KEY ("inputMaterialId", "userId") REFERENCES "WatermarkMaterial"("id", "userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WatermarkRenderInput" ADD CONSTRAINT "WatermarkRenderInput_jobId_userId_fkey" FOREIGN KEY ("jobId", "userId") REFERENCES "WatermarkRenderJob"("id", "userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WatermarkRenderInput" ADD CONSTRAINT "WatermarkRenderInput_materialId_userId_fkey" FOREIGN KEY ("materialId", "userId") REFERENCES "WatermarkMaterial"("id", "userId") ON DELETE RESTRICT ON UPDATE CASCADE;
