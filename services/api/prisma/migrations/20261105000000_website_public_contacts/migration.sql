-- Structured public contact details are supplied explicitly by the publisher.
-- Never backfill these columns from private account phone numbers.
ALTER TABLE "WebsitePublication"
  ADD COLUMN "publisherName" VARCHAR(80) NOT NULL DEFAULT '',
  ADD COLUMN "publisherPhone" VARCHAR(30) NOT NULL DEFAULT '',
  ADD COLUMN "contactConsentAt" TIMESTAMP(3);
