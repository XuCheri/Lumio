CREATE TYPE "WebsitePublicationKind" AS ENUM ('artist', 'merchant');
CREATE TYPE "WebsitePublicationStatus" AS ENUM ('draft', 'pending', 'published', 'rejected', 'withdrawn');
CREATE TYPE "WebsitePublicationCoverStyle" AS ENUM ('tide', 'moon', 'bloom');

CREATE TABLE "WebsitePublication" (
    "id" UUID NOT NULL,
    "authorId" TEXT NOT NULL,
    "kind" "WebsitePublicationKind" NOT NULL,
    "displayName" VARCHAR(80) NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "summary" VARCHAR(240) NOT NULL,
    "body" VARCHAR(12000) NOT NULL,
    "city" VARCHAR(80) NOT NULL DEFAULT '',
    "contactText" VARCHAR(200) NOT NULL DEFAULT '',
    "coverStyle" "WebsitePublicationCoverStyle" NOT NULL DEFAULT 'tide',
    "status" "WebsitePublicationStatus" NOT NULL DEFAULT 'draft',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "reason" VARCHAR(1000) NOT NULL DEFAULT '',
    "submittedAt" TIMESTAMP(3),
    "reviewedAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "reviewedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "WebsitePublication_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WebsitePublicationEvent" (
    "id" UUID NOT NULL,
    "publicationId" UUID NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorType" VARCHAR(10) NOT NULL,
    "action" VARCHAR(20) NOT NULL,
    "revision" INTEGER NOT NULL,
    "fromStatus" "WebsitePublicationStatus",
    "toStatus" "WebsitePublicationStatus" NOT NULL,
    "reason" VARCHAR(1000) NOT NULL DEFAULT '',
    "snapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WebsitePublicationEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "WebsitePublication_authorId_updatedAt_id_idx" ON "WebsitePublication"("authorId", "updatedAt", "id");
CREATE INDEX "WebsitePublication_status_kind_publishedAt_id_idx" ON "WebsitePublication"("status", "kind", "publishedAt", "id");
CREATE INDEX "WebsitePublication_status_updatedAt_id_idx" ON "WebsitePublication"("status", "updatedAt", "id");
CREATE UNIQUE INDEX "WebsitePublicationEvent_publicationId_revision_key" ON "WebsitePublicationEvent"("publicationId", "revision");
CREATE INDEX "WebsitePublicationEvent_publicationId_createdAt_idx" ON "WebsitePublicationEvent"("publicationId", "createdAt");
ALTER TABLE "WebsitePublication" ADD CONSTRAINT "WebsitePublication_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WebsitePublicationEvent" ADD CONSTRAINT "WebsitePublicationEvent_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "WebsitePublication"("id") ON DELETE CASCADE ON UPDATE CASCADE;
