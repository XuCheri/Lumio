import { useColorScheme } from "react-native";

/**
 * 与 global.css 的 CSS 变量保持一致的 JS 取值。
 * className 负责布局/表面色；图标(lucide)、Tab 高亮等需要 JS 颜色值时用此 hook。
 */
// 亮色：蓝色为主（背景 CDE5FF）+ 副色米白 FFFCF1 与白色
const light = {
  bg: "#CDE5FF",
  surface: "#FFFFFF",
  surfaceMuted: "#FFFCF1",
  border: "#B7D3F2",
  fg: "#16243F",
  fgMuted: "#5A6B86",
  aqua: "#2F6FD8",
  warm: "#5C93EF",
  violet: "#6E8CE6",
  gold: "#D99A2E",
  positive: "#3CAC79",
  danger: "#E5484D", // 错误/校验失败（登录等表单）
  shadow: "#6897ED", // 亮色阴影：蓝色调
} as const;

const dark = {
  bg: "#121018",
  surface: "#1E1A26",
  surfaceMuted: "#282032",
  border: "#3C3248",
  fg: "#F5F0FA",
  fgMuted: "#B2A6BC",
  aqua: "#78D8D6",
  warm: "#FF95B8",
  violet: "#B8A4FF",
  gold: "#FFC77D",
  positive: "#83D7A7",
  danger: "#FF6B6B", // 错误（暗色更亮的红）
  shadow: "#000000", // 暗色阴影：近黑
} as const;

export type Tokens = { [K in keyof typeof light]: string };

export function useTokens(): Tokens {
  const scheme = useColorScheme();
  return scheme === "dark" ? dark : light;
}

export const palettes = { light, dark };

/** 统一的柔和阴影（亮色用蓝色 shadow token，暗色近黑）。Web 转 box-shadow，原生用 shadow/elevation。 */
export function shadow(t: Tokens, level: "sm" | "md" | "lg" = "md") {
  const cfg = {
    sm: { h: 3, r: 10, o: 0.14, e: 2 },
    md: { h: 6, r: 16, o: 0.18, e: 3 },
    lg: { h: 8, r: 20, o: 0.18, e: 10 },
  }[level];
  return {
    shadowColor: t.shadow,
    shadowOffset: { width: 0, height: cfg.h },
    shadowOpacity: cfg.o,
    shadowRadius: cfg.r,
    elevation: cfg.e,
  };
}
