import type { GachaPool } from "@lumio/shared";

/** 题材分类（mock）。综合=全部，限定按 pool.tier，其余按 id 稳定派 1~2 个。真实题材标签待接数据。 */
export const THEME_POOL = ["情侣款", "闺蜜款", "日系", "Q版", "古风", "男头", "女头", "日漫", "厚涂", "双男"];
export const THEMES = ["综合", "限定", ...THEME_POOL];

export function poolThemes(p: GachaPool): Set<string> {
  const h = [...p.id].reduce((a, c) => a + c.charCodeAt(0), 0);
  const s = new Set<string>([THEME_POOL[h % THEME_POOL.length], THEME_POOL[(h * 7 + 3) % THEME_POOL.length]]);
  if (p.tier === "limited") s.add("限定");
  return s;
}
