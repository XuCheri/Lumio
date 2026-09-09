import type { GachaPool } from "@lumio/shared";

/** 题材来自发布版本；没有标签的旧内容不虚构分类。 */
export const THEME_POOL = [
  "情侣款",
  "闺蜜款",
  "日系",
  "Q版",
  "古风",
  "男头",
  "女头",
  "日漫",
  "厚涂",
  "双男",
];
export const THEMES = ["综合", "限定", ...THEME_POOL];

export function poolThemes(p: GachaPool): Set<string> {
  const s = new Set<string>(p.themes ?? []);
  if (p.tier === "limited") s.add("限定");
  return s;
}
