ALTER TYPE "WebsitePublicationStatus" ADD VALUE 'approved';
CREATE TYPE "WebsitePublicationPaymentStatus" AS ENUM ('pending','paid','closed','paid_review_required');
ALTER TABLE "WebsitePublication" ADD COLUMN "publicationFeePaidAt" TIMESTAMP(3), ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "feeWaiverReason" VARCHAR(200) NOT NULL DEFAULT '';
CREATE TABLE "WebsitePublicationPaymentOrder" (
 "id" UUID NOT NULL, "requestId" UUID NOT NULL, "publicationId" UUID NOT NULL, "authorId" TEXT NOT NULL,
 "publicationRevision" INTEGER NOT NULL, "amountFen" INTEGER NOT NULL, "terminal" VARCHAR(3) NOT NULL,
 "status" "WebsitePublicationPaymentStatus" NOT NULL DEFAULT 'pending', "tradeNo" VARCHAR(64),
 "expiresAt" TIMESTAMP(3) NOT NULL, "paidAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "WebsitePublicationPaymentOrder_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "WebsitePublicationPaymentOrder_amount_check" CHECK ("amountFen">0 AND "amountFen"<=10000000),
 CONSTRAINT "WebsitePublicationPaymentOrder_revision_check" CHECK ("publicationRevision">0),
 CONSTRAINT "WebsitePublicationPaymentOrder_terminal_check" CHECK ("terminal" IN ('pc','wap'))
);
CREATE UNIQUE INDEX "WebsitePublicationPaymentOrder_requestId_key" ON "WebsitePublicationPaymentOrder"("requestId");
CREATE UNIQUE INDEX "WebsitePublicationPaymentOrder_tradeNo_key" ON "WebsitePublicationPaymentOrder"("tradeNo");
CREATE INDEX "WebsitePublicationPaymentOrder_authorId_createdAt_id_idx" ON "WebsitePublicationPaymentOrder"("authorId","createdAt","id");
CREATE INDEX "WebsitePublicationPaymentOrder_publicationId_status_idx" ON "WebsitePublicationPaymentOrder"("publicationId","status");
ALTER TABLE "WebsitePublicationPaymentOrder" ADD CONSTRAINT "WebsitePublicationPaymentOrder_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "WebsitePublication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WebsitePublicationPaymentOrder" ADD CONSTRAINT "WebsitePublicationPaymentOrder_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
