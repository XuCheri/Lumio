import { useColorScheme } from "react-native";

/**
 * 与 global.css 的 CSS 变量保持一致的 JS 取值。
 * className 负责布局/表面色；图标(lucide)、Tab 高亮等需要 JS 颜色值时用此 hook。
 *
 * 「潮汐少女」二次元配色：奶油底 + 珊瑚粉(主) + 薰衣草 + 水色青 + 闪金。
 * 历史命名保留(aqua/warm/violet)以兼容既有屏幕：aqua=主色(珊瑚粉)、warm/violet=薰衣草。
 * 新代码请优先用语义名：coral / lav / water / gold / ink / soft。
 */
const light = {
  bg: "#FFF5FB",
  surface: "#FFFFFF",
  surfaceMuted: "#FBEAF5",
  border: "#F2DAEC",
  fg: "#3D2B57",
  fgMuted: "#8A7AA6",
  aqua: "#FF5C90", // 历史名=主色 → 珊瑚粉深
  warm: "#B79CF5", // → 薰衣草
  violet: "#9C7BF0", // → 薰衣草深
  gold: "#F4C95D",
  positive: "#3FC79A",
  danger: "#FF6B6B",
  shadow: "#B98BD0", // 柔阴影：薰衣草紫调(不再用灰)
  // 新语义名
  coral: "#FF7FA8",
  coralD: "#FF5C90",
  lav: "#B79CF5",
  lavD: "#9C7BF0",
  water: "#57D3DE",
  waterD: "#31BFCE",
  goldLt: "#FFE9A8",
  ink: "#3D2B57",
  soft: "#8A7AA6",
  cream: "#FFF5FB",
  warn: "#F6B33D",
  glassBg: "rgba(255,255,255,0.72)", // 毛玻璃卡背景(浮在插画上)
  glassBorder: "rgba(255,255,255,0.85)",
} as const;

const dark = {
  bg: "#1D162B",
  surface: "#2B213D",
  surfaceMuted: "#362A4A",
  border: "#4A3C64",
  fg: "#F5EEFF",
  fgMuted: "#B8AACD",
  aqua: "#FF85AD",
  warm: "#C7B4F8",
  violet: "#C7B4F8",
  gold: "#FFD985",
  positive: "#69E0BE",
  danger: "#FF7A7A",
  shadow: "#000000",
  coral: "#FF9EC1",
  coralD: "#FF85AD",
  lav: "#C7B4F8",
  lavD: "#B79CF5",
  water: "#7EE3E8",
  waterD: "#57D3DE",
  goldLt: "#FFE9A8",
  ink: "#F5EEFF",
  soft: "#B8AACD",
  cream: "#1D162B",
  warn: "#F6B33D",
  glassBg: "rgba(70,58,96,0.62)",
  glassBorder: "rgba(255,255,255,0.14)",
} as const;

export type Tokens = { [K in keyof typeof light]: string };

export function useTokens(): Tokens {
  const scheme = useColorScheme();
  return scheme === "dark" ? dark : light;
}

export const palettes = { light, dark };

/** 品牌渐变预设(配合 expo-linear-gradient 的 colors 属性)。 */
export const gradients = {
  sweet: ["#FF9EC1", "#B79CF5"], // 主 CTA
  tide: ["#7DE3E8", "#B79CF5"], // 信息/图标
  gold: ["#FFE9A8", "#F4C95D"], // 会员/金
  holo: ["#F4C95D", "#FF7FA8", "#B79CF5", "#57D3DE"], // SSR 幻彩
  abyss: ["#3A4E8C", "#2A2F63", "#241B4A"], // 抽卡深海场景
  tideSky: ["#FFDCEB", "#EBD6FB", "#CDE6FB", "#BFF0EC"], // 首页黄昏潮汐
} as const;

/** 统一的柔和阴影(亮色用紫调 shadow token，暗色近黑)。Web 转 box-shadow，原生用 shadow/elevation。 */
export function shadow(t: Tokens, level: "sm" | "md" | "lg" = "md") {
  const cfg = {
    sm: { h: 4, r: 12, o: 0.16, e: 2 },
    md: { h: 8, r: 20, o: 0.2, e: 4 },
    lg: { h: 12, r: 26, o: 0.22, e: 10 },
  }[level];
  return {
    shadowColor: t.shadow,
    shadowOffset: { width: 0, height: cfg.h },
    shadowOpacity: cfg.o,
    shadowRadius: cfg.r,
    elevation: cfg.e,
  };
}
