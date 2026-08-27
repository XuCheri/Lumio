import { membershipPlans, type MembershipTier, type PaidTier } from "./membership";
import * as S from "./schema";
import { z } from "zod";

/**
 * 账户侧只读视图：会员、绑定、抽卡历史。
 * 订阅与支付仍走后续 Order 模块；这里不包含任何客户端发币字段。
 */

export const MembershipTierSchema = z.enum(["none", "monthly", "quarterly", "annual"]);

export const MembershipView = z.object({
  tier: MembershipTierSchema,
  expiresAt: z.string().datetime().nullable(),
  dailyUsed: z.number().int().nonnegative(),
  /** 上海时区的 YYYY-MM-DD，与抽卡每日免费切日一致。 */
  dailyDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dailyFreeTotal: z.number().int().nonnegative(),
  dailyFreeLeft: z.number().int().nonnegative(),
  isMember: z.boolean(),
});
export type MembershipView = z.infer<typeof MembershipView>;

export const BondPartnerView = z.object({
  id: z.string().min(1),
  nickname: z.string(),
  avatarUrl: z.string().nullable(),
});
export type BondPartnerView = z.infer<typeof BondPartnerView>;

export const BondStatus = z.enum(["none", "invited", "bonded"]);
export type BondStatus = z.infer<typeof BondStatus>;

export const BondView = z.object({
  status: BondStatus,
  type: S.RelationshipType.nullable(),
  code: z.string().min(1).nullable(),
  partner: BondPartnerView.nullable(),
  anniversary: z.string().datetime().nullable(),
});
export type BondView = z.infer<typeof BondView>;

export const BondInviteInput = z.object({
  type: S.RelationshipType,
});
export type BondInviteInput = z.infer<typeof BondInviteInput>;

export const BondAcceptInput = z.object({
  code: z
    .string()
    .trim()
    .min(6, "邀请码格式不对")
    .max(32)
    .regex(/^[A-Za-z0-9-]+$/, "邀请码格式不对"),
});
export type BondAcceptInput = z.infer<typeof BondAcceptInput>;

export const DrawHistoryPage = z.object({
  items: z.array(S.GachaDraw),
  nextCursor: z.string().min(1).nullable(),
});
export type DrawHistoryPage = z.infer<typeof DrawHistoryPage>;

export function membershipQuota(tier: MembershipTier, isActive: boolean): {
  dailyFreeTotal: number;
} {
  if (!isActive || tier === "none") return { dailyFreeTotal: 0 };
  return { dailyFreeTotal: membershipPlans[tier as PaidTier].dailyFreeDraws };
}
