-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "attributionRevision" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Pool" ADD COLUMN     "attributionRevision" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "merchantId" TEXT;

-- AlterTable
ALTER TABLE "GachaDraw" ADD COLUMN     "merchantSnapshot" JSONB;

-- AlterTable
ALTER TABLE "GachaDrawResult" ADD COLUMN     "artistsSnapshot" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "Entitlement" ADD COLUMN     "artistsSnapshot" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "merchantSnapshot" JSONB;

-- CreateTable
CREATE TABLE "ProductArtist" (
    "productId" TEXT NOT NULL,
    "artistId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "ProductArtist_pkey" PRIMARY KEY ("productId","artistId")
);

-- CreateIndex
CREATE INDEX "ProductArtist_artistId_idx" ON "ProductArtist"("artistId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductArtist_productId_position_key" ON "ProductArtist"("productId", "position");

-- CreateIndex
CREATE INDEX "Pool_merchantId_idx" ON "Pool"("merchantId");

-- AddForeignKey
ALTER TABLE "Pool" ADD CONSTRAINT "Pool_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductArtist" ADD CONSTRAINT "ProductArtist_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductArtist" ADD CONSTRAINT "ProductArtist_artistId_fkey" FOREIGN KEY ("artistId") REFERENCES "Artist"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
