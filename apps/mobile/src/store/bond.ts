import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { appStorage } from "@/lib/storage";

/**
 * 情侣/闺蜜绑定（mock）。绑定后解锁 boundOnly 专属奖池。
 * 本地持久化；接真实后端时邀请码校验/关系存储走服务端。
 */

export type BondType = "couple" | "bestie";

type BondState = {
  status: "none" | "bonded";
  type: BondType | null;
  partnerName: string;
  partnerAvatar: string;
  anniversary: string;
  myCode: string;
  bind: (code: string, type: BondType) => { ok: boolean; reason?: string };
  unbind: () => void;
};

const PARTNER: Record<BondType, { name: string; seed: string }> = {
  couple: { name: "小潮", seed: "partner-couple" },
  bestie: { name: "小汐", seed: "partner-bestie" },
};

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`;
}

export const useBond = create<BondState>()(
  persist(
    (set) => ({
      status: "none",
      type: null,
      partnerName: "",
      partnerAvatar: "",
      anniversary: "",
      myCode: "LUMIO-ME-0001",

  bind(code, type) {
    const c = code.trim().toUpperCase();
    if (c.length < 6) return { ok: false, reason: "邀请码格式不对，再看看～" };
    if (c === "LUMIO-ME-0001") return { ok: false, reason: "不能绑定自己的邀请码哦" };
    const p = PARTNER[type];
    set({
      status: "bonded",
      type,
      partnerName: p.name,
      partnerAvatar: `https://picsum.photos/seed/lumio-${p.seed}/120/120`,
      anniversary: today(),
    });
    return { ok: true };
  },

      unbind() {
        set({ status: "none", type: null, partnerName: "", partnerAvatar: "", anniversary: "" });
      },
    }),
    { name: "lumio-bond", version: 1, storage: createJSONStorage(() => appStorage) },
  ),
);
