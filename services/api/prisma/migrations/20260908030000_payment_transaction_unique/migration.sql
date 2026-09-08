-- 不删除或合并历史支付证据；出现重复交易时中止迁移，交由核账处理。
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "Payment" WHERE "externalId" IS NOT NULL
    GROUP BY "channel", "externalId" HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate payment transactions require reconciliation before migration';
  END IF;
END $$;

CREATE UNIQUE INDEX "Payment_channel_externalId_key" ON "Payment"("channel", "externalId");
