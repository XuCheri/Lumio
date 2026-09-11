-- Existing payments retain their original identity and are not granted synthetic Apple bindings.
ALTER TABLE "Payment" ADD COLUMN "appAccountToken" UUID;
CREATE UNIQUE INDEX "Payment_appAccountToken_key" ON "Payment"("appAccountToken");
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_apple_binding_channel_check"
  CHECK ("appAccountToken" IS NULL OR "channel" = 'apple_iap');
