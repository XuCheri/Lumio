import { describe, expect, it } from "vitest";

import { isRare, pickWeighted, pickWithPity } from "./gacha-engine";
import type { GachaItem } from "./types";

const item = (id: string, rate: number, rarity: GachaItem["rarity"] = "normal"): GachaItem => ({
  id,
  productId: id,
  name: id,
  rarity,
  rate,
  totalStock: 100,
  remainingStock: 100,
  thumbUrl: "x",
});

// 线性同余的确定性 rng（避免 Math.random，可复现）
function seededRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
}

describe("pickWeighted", () => {
  it("rng=0 命中第一个正权重项，接近 1 命中最后一个正权重项", () => {
    const items = [item("a", 0.2), item("b", 0.3)];
    expect(pickWeighted(items, () => 0).id).toBe("a");
    expect(pickWeighted(items, () => 0.999).id).toBe("b");
  });

  it("忽略零权重和负权重项，rng=0 也不会命中它们", () => {
    const items = [item("zero", 0), item("negative", -1), item("a", 0.2), item("tail-zero", 0)];
    expect(pickWeighted(items, () => 0).id).toBe("a");
    expect(pickWeighted(items, () => 0.999999).id).toBe("a");
  });

  it("总权重不大于 0 时报错", () => {
    expect(() => pickWeighted([item("zero", 0), item("negative", -1)], () => 0.5)).toThrow(
      "奖池总权重必须大于 0",
    );
  });

  it("对 rng 数值边界做安全夹取，非有限数报错", () => {
    const items = [item("a", 0.2), item("b", 0.3), item("zero", 0)];
    expect(pickWeighted(items, () => -0.1).id).toBe("a");
    expect(pickWeighted(items, () => 1).id).toBe("b");
    expect(pickWeighted(items, () => 2).id).toBe("b");
    expect(() => pickWeighted(items, () => Number.NaN)).toThrow("随机数必须是有限数");
  });
  it("大样本下大致符合权重比例", () => {
    const items = [item("a", 0.9), item("rare", 0.1, "rare")];
    const rng = seededRng(7);
    let a = 0;
    const n = 4000;
    for (let i = 0; i < n; i++) if (pickWeighted(items, rng).id === "a") a++;
    expect(a / n).toBeGreaterThan(0.82);
    expect(a / n).toBeLessThan(0.97);
  });
});

describe("pickWithPity", () => {
  it("pityDue 时必出稀有/隐藏", () => {
    const items = [item("a", 0.9), item("r", 0.05, "rare"), item("h", 0.05, "hidden")];
    for (let i = 0; i < 20; i++) {
      const got = pickWithPity(items, () => i / 20, true);
      expect(isRare(got.rarity)).toBe(true);
    }
  });
  it("非 pityDue 正常加权（无稀有时回落常规）", () => {
    const items = [item("a", 1)];
    expect(pickWithPity(items, () => 0.5, false).id).toBe("a");
    // pityDue 但池中无稀有 → 回落正常抽
    expect(pickWithPity(items, () => 0.5, true).id).toBe("a");
  });
  it("pityDue 时不会把零权重稀有项当作可抽项", () => {
    const items = [item("a", 1), item("disabled-rare", 0, "rare")];
    expect(pickWithPity(items, () => 0, true).id).toBe("a");
  });
});
