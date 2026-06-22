import type { GachaItem, Rarity } from "./types";

/**
 * 抽卡纯逻辑（FE mock 与未来后端共用的参考实现）。
 * rng 注入便于测试；按 item.rate 归一化加权。真实抽取以服务端权威 RNG 为准。
 */

const RARE_TIERS: Rarity[] = ["rare", "hidden"];
export const isRare = (r: Rarity) => RARE_TIERS.includes(r);

/** 按 rate 加权随机抽一个（归一化）。rng() ∈ [0,1)。 */
export function pickWeighted(items: GachaItem[], rng: () => number): GachaItem {
  const last = items[items.length - 1];
  if (last === undefined) throw new Error("奖池为空");
  const total = items.reduce((s, it) => s + it.rate, 0);
  if (total <= 0) return items[Math.min(items.length - 1, Math.floor(rng() * items.length))] ?? last;
  let r = rng() * total;
  for (const it of items) {
    r -= it.rate;
    if (r <= 0) return it;
  }
  return last;
}

/** 保底：pityDue 时只在稀有/隐藏中抽（若有库存）；否则正常加权。 */
export function pickWithPity(items: GachaItem[], rng: () => number, pityDue: boolean): GachaItem {
  if (pityDue) {
    const rares = items.filter((it) => isRare(it.rarity));
    if (rares.length > 0) return pickWeighted(rares, rng);
  }
  return pickWeighted(items, rng);
}
