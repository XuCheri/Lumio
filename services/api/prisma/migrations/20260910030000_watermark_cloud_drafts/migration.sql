-- CreateTable
CREATE TABLE "WatermarkDraft" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "recipe" JSONB NOT NULL,
    "layerCount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WatermarkDraft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WatermarkDraftRevision" (
    "id" TEXT NOT NULL,
    "draftId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "requestId" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "recipe" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WatermarkDraftRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WatermarkMaterial" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "inputSha256" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "objectKey" TEXT NOT NULL,
    "leaseToken" TEXT,
    "leaseUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WatermarkMaterial_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WatermarkDraftMaterial" (
    "revisionId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "WatermarkDraftMaterial_pkey" PRIMARY KEY ("revisionId","materialId")
);

-- CreateIndex
CREATE INDEX "WatermarkDraft_userId_status_updatedAt_id_idx" ON "WatermarkDraft"("userId", "status", "updatedAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "WatermarkDraft_id_userId_key" ON "WatermarkDraft"("id", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "WatermarkDraftRevision_id_userId_key" ON "WatermarkDraftRevision"("id", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "WatermarkDraftRevision_draftId_revision_key" ON "WatermarkDraftRevision"("draftId", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "WatermarkDraftRevision_userId_requestId_key" ON "WatermarkDraftRevision"("userId", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "WatermarkMaterial_objectKey_key" ON "WatermarkMaterial"("objectKey");

-- CreateIndex
CREATE INDEX "WatermarkMaterial_userId_createdAt_idx" ON "WatermarkMaterial"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "WatermarkMaterial_status_leaseUntil_idx" ON "WatermarkMaterial"("status", "leaseUntil");

-- CreateIndex
CREATE UNIQUE INDEX "WatermarkMaterial_id_userId_key" ON "WatermarkMaterial"("id", "userId");

-- CreateIndex
CREATE INDEX "WatermarkDraftMaterial_materialId_userId_idx" ON "WatermarkDraftMaterial"("materialId", "userId");

-- AddForeignKey
ALTER TABLE "WatermarkDraft" ADD CONSTRAINT "WatermarkDraft_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WatermarkDraftRevision" ADD CONSTRAINT "WatermarkDraftRevision_draftId_userId_fkey" FOREIGN KEY ("draftId", "userId") REFERENCES "WatermarkDraft"("id", "userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WatermarkMaterial" ADD CONSTRAINT "WatermarkMaterial_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WatermarkDraftMaterial" ADD CONSTRAINT "WatermarkDraftMaterial_revisionId_userId_fkey" FOREIGN KEY ("revisionId", "userId") REFERENCES "WatermarkDraftRevision"("id", "userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WatermarkDraftMaterial" ADD CONSTRAINT "WatermarkDraftMaterial_materialId_userId_fkey" FOREIGN KEY ("materialId", "userId") REFERENCES "WatermarkMaterial"("id", "userId") ON DELETE RESTRICT ON UPDATE CASCADE;
