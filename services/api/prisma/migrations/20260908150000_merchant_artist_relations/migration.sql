CREATE TYPE "MerchantArtistStatus" AS ENUM ('linked', 'unlinked');

CREATE TABLE "MerchantArtist" (
    "id" TEXT NOT NULL,
    "merchantId" TEXT NOT NULL,
    "artistId" TEXT NOT NULL,
    "status" "MerchantArtistStatus" NOT NULL DEFAULT 'linked',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MerchantArtist_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MerchantArtist_merchantId_artistId_key" ON "MerchantArtist"("merchantId", "artistId");
CREATE INDEX "MerchantArtist_merchantId_status_createdAt_idx" ON "MerchantArtist"("merchantId", "status", "createdAt");
CREATE INDEX "MerchantArtist_artistId_status_createdAt_idx" ON "MerchantArtist"("artistId", "status", "createdAt");
ALTER TABLE "MerchantArtist" ADD CONSTRAINT "MerchantArtist_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MerchantArtist" ADD CONSTRAINT "MerchantArtist_artistId_fkey" FOREIGN KEY ("artistId") REFERENCES "Artist"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
