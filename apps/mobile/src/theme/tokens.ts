import { useColorScheme } from "react-native";

/**
 * 与 global.css 的 CSS 变量保持一致的 JS 取值。
 * className 负责布局/表面色；图标(lucide)、Tab 高亮等需要 JS 颜色值时用此 hook。
 */
const light = {
  bg: "#FAF7F4",
  surface: "#FFFFFF",
  surfaceMuted: "#F7F0F8",
  border: "#EEDEE8",
  fg: "#201B26",
  fgMuted: "#7C6B7C",
  aqua: "#4FB8B8",
  warm: "#FF7AA2",
  violet: "#A78BFA",
  gold: "#F0A85F",
  positive: "#58B985",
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
} as const;

export type Tokens = { [K in keyof typeof light]: string };

export function useTokens(): Tokens {
  const scheme = useColorScheme();
  return scheme === "dark" ? dark : light;
}

export const palettes = { light, dark };
