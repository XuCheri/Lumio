import { membershipPlans, paidTiers, type PaidTier } from "./membership";
import { z } from "zod";

/**
 * 一期可售 SKU：钻石档位 + 会员。直购商品不在此列。
 * Apple IAP 的 productId 认证通过后必须与 App Store Connect 一致。
 */

export const PaymentChannelSchema = z.enum([
  "apple_iap",
  "wechat_pay",
  "alipay",
]);
export type PaymentChannel = z.infer<typeof PaymentChannelSchema>;

export const DiamondPack = z.object({
  skuId: z.string().min(1),
  kind: z.literal("topup"),
  label: z.string(),
  amountCny: z.number().int().positive(),
  diamonds: z.number().int().positive(),
  bonus: z.number().int().nonnegative(),
  appleProductId: z.string().min(1),
});
export type DiamondPack = z.infer<typeof DiamondPack>;

export const MembershipSku = z.object({
  skuId: z.string().min(1),
  kind: z.literal("membership"),
  tier: z.enum(["monthly", "quarterly", "annual"]),
  label: z.string(),
  amountCny: z.number().int().positive(),
  durationDays: z.number().int().positive(),
  bonusDiamonds: z.number().int().nonnegative(),
  appleProductId: z.string().min(1),
});
export type MembershipSku = z.infer<typeof MembershipSku>;

export const CommerceSku = z.discriminatedUnion("kind", [
  DiamondPack,
  MembershipSku,
]);
export type CommerceSku = z.infer<typeof CommerceSku>;

export const diamondPacks: DiamondPack[] = [
  {
    skuId: "diamonds_6",
    kind: "topup",
    label: "60 钻",
    amountCny: 6,
    diamonds: 60,
    bonus: 0,
    appleProductId: "lumio.diamonds.6",
  },
  {
    skuId: "diamonds_30",
    kind: "topup",
    label: "300 钻 + 30",
    amountCny: 30,
    diamonds: 300,
    bonus: 30,
    appleProductId: "lumio.diamonds.30",
  },
  {
    skuId: "diamonds_68",
    kind: "topup",
    label: "680 钻 + 88",
    amountCny: 68,
    diamonds: 680,
    bonus: 88,
    appleProductId: "lumio.diamonds.68",
  },
  {
    skuId: "diamonds_128",
    kind: "topup",
    label: "1280 钻 + 188",
    amountCny: 128,
    diamonds: 1280,
    bonus: 188,
    appleProductId: "lumio.diamonds.128",
  },
  {
    skuId: "diamonds_328",
    kind: "topup",
    label: "3280 钻 + 520",
    amountCny: 328,
    diamonds: 3280,
    bonus: 520,
    appleProductId: "lumio.diamonds.328",
  },
  {
    skuId: "diamonds_648",
    kind: "topup",
    label: "6480 钻 + 1088",
    amountCny: 648,
    diamonds: 6480,
    bonus: 1088,
    appleProductId: "lumio.diamonds.648",
  },
];

export const membershipSkus: MembershipSku[] = paidTiers.map(
  (tier: PaidTier) => {
    const plan = membershipPlans[tier];
    return {
      skuId: `membership_${tier}`,
      kind: "membership" as const,
      tier,
      label: plan.label,
      amountCny: plan.priceCny,
      durationDays: plan.durationDays,
      bonusDiamonds: plan.signupBonusDiamonds,
      appleProductId: `lumio.membership.${tier}`,
    };
  },
);

export const commerceSkus: CommerceSku[] = [...diamondPacks, ...membershipSkus];

export function findCommerceSku(skuId: string): CommerceSku | undefined {
  return commerceSkus.find((sku) => sku.skuId === skuId);
}

export function diamondsForPack(pack: DiamondPack): number {
  return pack.diamonds + pack.bonus;
}

export const ChannelStatus = z.object({
  channel: PaymentChannelSchema,
  ready: z.boolean(),
  missing: z.array(z.string()),
});
export type ChannelStatus = z.infer<typeof ChannelStatus>;

export const StorageStatus = z.object({
  ready: z.boolean(),
  missing: z.array(z.string()),
});
export type StorageStatus = z.infer<typeof StorageStatus>;

export const CommerceStatus = z.object({
  channels: z.array(ChannelStatus),
  storage: StorageStatus,
  sms: z.object({
    ready: z.boolean(),
    missing: z.array(z.string()),
  }),
  oauth: z.object({
    apple: ChannelStatus.omit({ channel: true }),
    wechat: ChannelStatus.omit({ channel: true }),
    qq: ChannelStatus.omit({ channel: true }),
  }),
  devGrant: z.boolean(),
});
export type CommerceStatus = z.infer<typeof CommerceStatus>;

export const CreateOrderInput = z.object({
  skuId: z.string().min(1),
  channel: PaymentChannelSchema,
});
export type CreateOrderInput = z.infer<typeof CreateOrderInput>;

export const OrderView = z.object({
  orderId: z.string().min(1),
  skuId: z.string().min(1),
  amountCny: z.number().int().nonnegative(),
  channel: PaymentChannelSchema,
  status: z.enum([
    "pending",
    "paid",
    "fulfilled",
    "cancelled",
    "refunding",
    "refunded",
    "failed",
  ]),
  appleProductId: z.string().min(1).nullable(),
  appAccountToken: z.string().uuid().nullable(),
});
export type OrderView = z.infer<typeof OrderView>;

export const ConfirmAppleInput = z.object({
  orderId: z.string().min(1),
  transactionId: z.string().regex(/^\d{1,128}$/),
});
export type ConfirmAppleInput = z.infer<typeof ConfirmAppleInput>;

export const RecoverAppleInput = z.object({
  appAccountToken: z.string().uuid(),
  transactionId: z.string().regex(/^\d{1,128}$/),
});
export type RecoverAppleInput = z.infer<typeof RecoverAppleInput>;

export const EntitlementDownload = z.object({
  entitlementId: z.string().min(1),
  url: z.string().url(),
  expiresAt: z.string().datetime(),
});
export type EntitlementDownload = z.infer<typeof EntitlementDownload>;

export const AlipayOrderInput = z.object({
  skuId: z.string().min(1),
  requestId: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i),
}).strict();
export const AlipayPrepared = z.object({
  order: OrderView,
  orderString: z.string().min(1).max(32768).nullable(),
  expiresAt: z.string().datetime(),
  environment: z.enum(["production", "sandbox"]),
});
export type AlipayPrepared = z.infer<typeof AlipayPrepared>;
export const AlipayPending = z.object({
  items: z.array(OrderView).max(20),
  nextCursor: z.string().min(1).nullable(),
});
export type AlipayPending = z.infer<typeof AlipayPending>;
