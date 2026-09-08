import { z } from "zod";

export const CustomerOrderStatus = z.enum([
  "pending",
  "paid",
  "fulfilled",
  "cancelled",
  "refunding",
  "refunded",
  "failed",
]);
export const CustomerLedgerKind = z.enum([
  "buyer_top_up",
  "direct_purchase_debit",
  "gacha_draw_debit",
  "platform_fee_credit",
  "creator_pending_credit",
  "refund_credit",
  "settlement_paid",
]);
const time = z.string().datetime();
export const CustomerSummary = z.object({
  id: z.string(),
  nickname: z.string(),
  lumioNo: z.string().nullable(),
  maskedPhone: z.string().nullable(),
  createdAt: time,
  deletedAt: time.nullable(),
});
export type CustomerSummary = z.infer<typeof CustomerSummary>;
export const CustomerDetail = CustomerSummary.extend({
  wallet: z
    .object({
      diamonds: z.number().int(),
      gachaTickets: z.number().int(),
      updatedAt: time,
    })
    .nullable(),
  membership: z
    .object({ tier: z.string(), expiresAt: time.nullable() })
    .nullable(),
  orderCount: z.number().int(),
  ledgerCount: z.number().int(),
  assetCount: z.number().int(),
});
export type CustomerDetail = z.infer<typeof CustomerDetail>;
export const CustomerOrder = z.object({
  id: z.string(),
  userId: z.string(),
  kind: z.string(),
  skuId: z.string(),
  // 兼容当前订单表：amountCny 为整数元，不能按分换算。
  amountCny: z.number().int(),
  status: CustomerOrderStatus,
  createdAt: time,
  paidAt: time.nullable(),
  channel: z.string().nullable(),
});
export type CustomerOrder = z.infer<typeof CustomerOrder>;
export const CustomerOrderDetail = CustomerOrder.extend({
  user: CustomerSummary,
  externalId: z.string().nullable(),
  paymentCreatedAt: time.nullable(),
});
export type CustomerOrderDetail = z.infer<typeof CustomerOrderDetail>;
export const CustomerLedger = z.object({
  id: z.string(),
  kind: CustomerLedgerKind,
  title: z.string(),
  diamonds: z.number().int(),
  tickets: z.number().int(),
  balanceDiamonds: z.number().int(),
  balanceTickets: z.number().int(),
  referenceType: z.string(),
  referenceId: z.string(),
  linkedOrderId: z.string().nullable(),
  createdAt: time,
});
export type CustomerLedger = z.infer<typeof CustomerLedger>;
export const CustomerAsset = z.object({
  id: z.string(),
  productId: z.string(),
  title: z.string(),
  status: z.string(),
  kind: z.string(),
  traceId: z.string(),
  acquiredAt: time,
  expiresAt: time.nullable(),
  remainingUses: z.number().int().nullable(),
});
export type CustomerAsset = z.infer<typeof CustomerAsset>;
export type CustomerPage<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
};
export type CustomerPageQuery = { page?: number; pageSize?: number };
export type CustomerQuery = CustomerPageQuery & {
  q?: string;
  status?: "active" | "deleted";
};
export type CustomerOrderQuery = CustomerPageQuery & {
  q?: string;
  userId?: string;
  status?: z.infer<typeof CustomerOrderStatus>;
  from?: string;
  to?: string;
};
export type CustomerLedgerQuery = CustomerPageQuery & {
  kind?: z.infer<typeof CustomerLedgerKind>;
  orderId?: string;
  from?: string;
  to?: string;
};
