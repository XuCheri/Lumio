CREATE TABLE "PoolDraft" (
  "id" UUID NOT NULL,
  "title" VARCHAR(80) NOT NULL,
  "config" JSONB NOT NULL,
  "archived" BOOLEAN NOT NULL DEFAULT false,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PoolDraft_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PoolDraft_archived_createdAt_id_idx" ON "PoolDraft"("archived", "createdAt", "id");
