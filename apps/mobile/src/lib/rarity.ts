import { Platform } from "react-native";

import type { Rarity } from "@lumio/shared";

/**
 * 稀有度视觉的单一事实来源(抽卡出货 / 背包 / 池详情等复用)。
 * SSR(hidden)=闪金 · SR(rare)=薰衣草 · R(normal)=水色浅。
 */

const web = Platform.OS === "web";

export const RARITY_META: Record<Rarity, { tag: string; label: string; color: string }> = {
  hidden: { tag: "SSR", label: "SSR · 隐藏", color: "#F4C95D" },
  rare: { tag: "SR", label: "SR · 稀有", color: "#9C7BF0" },
  normal: { tag: "R", label: "R · 常规", color: "#7FA3AC" },
};

/** SSR 幻彩渐变描边(配合 expo-linear-gradient 的 colors) */
export const RARITY_HOLO: readonly [string, string, ...string[]] = ["#F4C95D", "#FF7FA8", "#B79CF5", "#57D3DE"];

export function rarityBorder(r: Rarity) {
  return r === "hidden"
    ? { borderWidth: 2.5, borderColor: "#F4C95D" }
    : r === "rare"
      ? { borderWidth: 2, borderColor: "#B79CF5" }
      : { borderWidth: 1.5, borderColor: "#CDE7EA" };
}

export function rarityGlow(r: Rarity): { boxShadow: string } | null {
  if (!web) return null;
  return r === "hidden"
    ? { boxShadow: "0 0 18px rgba(244,201,93,0.8)" }
    : r === "rare"
      ? { boxShadow: "0 0 12px rgba(183,156,245,0.6)" }
      : null;
}
