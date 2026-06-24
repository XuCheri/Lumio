/**
 * 会员体系（mock 配置 · 数值为占位，运营定）。
 * 免费扭蛋为会员专属：各档每日免费抽次数不同；另含每月水印/流量券/折扣/开通赠钻等权益，按档位递增。
 */

export type MembershipTier = "none" | "monthly" | "quarterly" | "annual";
export type PaidTier = Exclude<MembershipTier, "none">;

export type MembershipPlan = {
  tier: PaidTier;
  label: string;
  priceCny: number; // mock 价格
  durationDays: number;
  dailyFreeDraws: number; // 每日免费扭蛋次数
  monthlyFreeWatermarks: number; // 每月免费水印次数
  monthlyTrafficVouchers: number; // 每月热度流量券（抖+等）
  fiveDrawDiscount: number; // 五连抽折扣，1=无折扣，0.95=9.5 折
  watermarkDiscount: number; // 水印流程折扣
  signupBonusDiamonds: number; // 开通赠钻
};

export const membershipPlans: Record<PaidTier, MembershipPlan> = {
  monthly: {
    tier: "monthly",
    label: "月度会员",
    priceCny: 15,
    durationDays: 30,
    dailyFreeDraws: 1,
    monthlyFreeWatermarks: 3,
    monthlyTrafficVouchers: 2,
    fiveDrawDiscount: 0.95,
    watermarkDiscount: 1,
    signupBonusDiamonds: 30,
  },
  quarterly: {
    tier: "quarterly",
    label: "季度会员",
    priceCny: 38,
    durationDays: 90,
    dailyFreeDraws: 2,
    monthlyFreeWatermarks: 8,
    monthlyTrafficVouchers: 5,
    fiveDrawDiscount: 0.9,
    watermarkDiscount: 0.95,
    signupBonusDiamonds: 120,
  },
  annual: {
    tier: "annual",
    label: "年度会员",
    priceCny: 118,
    durationDays: 365,
    dailyFreeDraws: 3,
    monthlyFreeWatermarks: 20,
    monthlyTrafficVouchers: 12,
    fiveDrawDiscount: 0.8,
    watermarkDiscount: 0.9,
    signupBonusDiamonds: 500,
  },
};

export const paidTiers: PaidTier[] = ["monthly", "quarterly", "annual"];

export const membershipTierLabel: Record<MembershipTier, string> = {
  none: "未开通会员",
  monthly: "月度会员",
  quarterly: "季度会员",
  annual: "年度会员",
};

const discountLabel = (d: number) => (d < 1 ? `${(d * 10).toFixed(1).replace(/\.0$/, "")} 折` : "—");

/** 会员页对比表的福利行 */
export type MembershipPerk = { key: string; label: string; value: (p: MembershipPlan) => string };
export const membershipPerks: MembershipPerk[] = [
  { key: "daily", label: "每日免费扭蛋", value: (p) => `${p.dailyFreeDraws} 次/日` },
  { key: "watermark", label: "每月免费水印", value: (p) => `${p.monthlyFreeWatermarks} 次` },
  { key: "voucher", label: "每月热度流量券", value: (p) => `${p.monthlyTrafficVouchers} 张` },
  { key: "fivedraw", label: "五连抽折扣", value: (p) => discountLabel(p.fiveDrawDiscount) },
  { key: "wmDiscount", label: "水印流程折扣", value: (p) => discountLabel(p.watermarkDiscount) },
  { key: "bonus", label: "开通赠钻", value: (p) => `+${p.signupBonusDiamonds}` },
];
