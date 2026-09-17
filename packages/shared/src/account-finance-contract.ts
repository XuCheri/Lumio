import { z } from "zod";
import { LedgerPage } from "./stage3-contract";

export const OwnOrderStatus = z.enum([
  "pending",
  "paid",
  "fulfilled",
  "cancelled",
  "refunding",
  "refunded",
  "failed",
]);
export type OwnOrderStatus = z.infer<typeof OwnOrderStatus>;
export const AccountFinanceQuery = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(20),
    cursor: z.string().min(1).max(200).optional(),
  })
  .strict();
export type AccountFinanceQuery = z.infer<typeof AccountFinanceQuery>;
export const OwnOrderQuery = AccountFinanceQuery.extend({
  status: OwnOrderStatus.optional(),
});
export type OwnOrderQuery = z.infer<typeof OwnOrderQuery>;
export const OwnOrderSummary = z.object({
  id: z.string().min(1),
  kind: z.string(),
  skuId: z.string(),
  amountCny: z.number().int().nonnegative(),
  status: OwnOrderStatus,
  channel: z.string().nullable(),
  createdAt: z.string().datetime(),
  paidAt: z.string().datetime().nullable(),
});
export type OwnOrderSummary = z.infer<typeof OwnOrderSummary>;
export const OwnOrderPage = z.object({
  items: z.array(OwnOrderSummary),
  nextCursor: z.string().min(1).nullable(),
});
export type OwnOrderPage = z.infer<typeof OwnOrderPage>;
export const OwnOrderDetail = z.object({
  order: OwnOrderSummary,
  ledger: LedgerPage,
});
export type OwnOrderDetail = z.infer<typeof OwnOrderDetail>;
