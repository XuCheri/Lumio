import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { appStorage } from "@/lib/storage";
import { membershipPlans, type MembershipTier, type PaidTier } from "@lumio/shared";

import { useGacha } from "./gacha";

/**
 * 会员有状态层（mock）。免费扭蛋为会员专属，按档位每日配额；本地持久化。
 * 接真实后端时改为服务端权威，本 store 只反映返回。
 */

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

type MembershipState = {
  tier: MembershipTier;
  expiresAt: string | null;
  dailyUsed: number;
  dailyDate: string;
  isMember: () => boolean;
  dailyFreeTotal: () => number;
  freeDrawsLeft: () => number;
  /** 消耗一次每日免费扭蛋；成功返回 true，无配额/非会员返回 false */
  consumeFreeDraw: () => boolean;
  subscribe: (tier: PaidTier) => void;
};

export const useMembership = create<MembershipState>()(
  persist(
    (set, get) => ({
      tier: "none",
      expiresAt: null,
      dailyUsed: 0,
      dailyDate: todayStr(),

  isMember() {
    const s = get();
    if (s.tier === "none") return false;
    // 到期失效（expiresAt 为 ISO 日期字符串，可直接比较）
    if (s.expiresAt && s.expiresAt < new Date().toISOString().slice(0, 10)) return false;
    return true;
  },

  dailyFreeTotal() {
    const s = get();
    return !s.isMember() || s.tier === "none" ? 0 : membershipPlans[s.tier].dailyFreeDraws;
  },

  freeDrawsLeft() {
    const s = get();
    if (!s.isMember() || s.tier === "none") return 0;
    const used = s.dailyDate === todayStr() ? s.dailyUsed : 0;
    return Math.max(0, membershipPlans[s.tier].dailyFreeDraws - used);
  },

  consumeFreeDraw() {
    const s = get();
    if (!s.isMember() || s.tier === "none") return false;
    const today = todayStr();
    const used = s.dailyDate === today ? s.dailyUsed : 0;
    const total = membershipPlans[s.tier].dailyFreeDraws;
    if (used >= total) return false;
    set({ dailyUsed: used + 1, dailyDate: today });
    return true;
  },

      subscribe(tier) {
        const plan = membershipPlans[tier];
        const exp = new Date();
        exp.setDate(exp.getDate() + plan.durationDays);
        set({ tier, expiresAt: exp.toISOString().slice(0, 10), dailyUsed: 0, dailyDate: todayStr() });
        // 开通赠钻（mock）
        useGacha.getState().topUp(plan.signupBonusDiamonds, "会员开通赠钻", "member");
      },
    }),
    {
      name: "lumio-membership",
      version: 1,
      storage: createJSONStorage(() => appStorage),
      partialize: (s) => ({ tier: s.tier, expiresAt: s.expiresAt, dailyUsed: s.dailyUsed, dailyDate: s.dailyDate }),
    },
  ),
);
