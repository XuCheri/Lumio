-- Existing files remain unbound. Do not infer which buyer owns a product-wide file.
ALTER TABLE "FileVariant" ADD COLUMN "entitlementId" TEXT;
CREATE UNIQUE INDEX "Entitlement_id_productId_key" ON "Entitlement"("id", "productId");
CREATE INDEX "FileVariant_entitlementId_kind_createdAt_idx" ON "FileVariant"("entitlementId", "kind", "createdAt");
ALTER TABLE "FileVariant" ADD CONSTRAINT "FileVariant_entitlementId_productId_fkey"
  FOREIGN KEY ("entitlementId", "productId") REFERENCES "Entitlement"("id", "productId")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FileVariant" ADD CONSTRAINT "FileVariant_delivery_kind_check"
  CHECK ("entitlementId" IS NULL OR "kind" IN ('traced_original', 'psd_package', 'live2d_package'));
