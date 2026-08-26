import type { GachaItem, Rarity } from "./types";

/**
 * 抽卡纯逻辑（FE mock 与未来后端共用的参考实现）。
 * rng 注入便于测试；按 item.rate 归一化加权。真实抽取以服务端权威 RNG 为准。
 */

const RARE_TIERS: Rarity[] = ["rare", "hidden"];
export const isRare = (r: Rarity) => RARE_TIERS.includes(r);

/**
 * 按正 rate 加权随机抽一个（归一化）。
 *
 * rate <= 0 的条目不会进入抽样；rng 的有限越界值会被夹到安全边界，
 * 因而 rng=0 不会误命中零权重项，rng=1 也只会回落到最后一个正权重项。
 */
export function pickWeighted(items: GachaItem[], rng: () => number): GachaItem {
  if (items.length === 0) throw new Error("奖池为空");

  const weighted = items.filter((item) => Number.isFinite(item.rate) && item.rate > 0);
  const total = weighted.reduce((sum, item) => sum + item.rate, 0);
  if (weighted.length === 0 || !Number.isFinite(total) || total <= 0) {
    throw new Error("奖池总权重必须大于 0");
  }

  const sample = rng();
  if (!Number.isFinite(sample)) throw new Error("随机数必须是有限数");

  // 合法 rng 为 [0,1)；夹取让测试桩或第三方 RNG 偶发返回边界值时仍安全。
  const unit = Math.min(Math.max(sample, 0), 1 - Number.EPSILON);
  const target = unit * total;
  let cumulative = 0;
  for (const item of weighted) {
    cumulative += item.rate;
    if (target < cumulative) return item;
  }

  // 浮点累加可能留下极小尾差，只能回落到最后一个正权重项。
  return weighted[weighted.length - 1]!;
}

/** 保底：pityDue 时只在稀有/隐藏中抽（若有库存）；否则正常加权。 */
export function pickWithPity(items: GachaItem[], rng: () => number, pityDue: boolean): GachaItem {
  if (pityDue) {
    const rares = items.filter((it) => isRare(it.rarity) && Number.isFinite(it.rate) && it.rate > 0);
    if (rares.length > 0) return pickWeighted(rares, rng);
  }
  return pickWeighted(items, rng);
}
