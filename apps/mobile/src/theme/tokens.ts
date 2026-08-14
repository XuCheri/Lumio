import { Platform, useColorScheme } from "react-native";

/**
 * 与 global.css 的 CSS 变量保持一致的 JS 取值。
 * className 负责布局/表面色；图标(lucide)、Tab 高亮等需要 JS 颜色值时用此 hook。
 *
 * 「雾感画册」配色：雾蓝画布 + 低对比透明表面 + 水色蓝主色。
 * 历史命名保留(aqua/warm/violet)以兼容既有屏幕：三者都收敛到冷调蓝色阶。
 * 新代码请优先用语义名：coral / lav / water / gold / ink / soft。
 */
const light = {
  bg: "#DDEFF6",
  surface: "rgba(255,255,255,0.58)",
  surfaceMuted: "rgba(255,255,255,0.32)",
  border: "rgba(255,255,255,0.34)",
  fg: "#29434E",
  fgMuted: "#78919C",
  aqua: "#76BDD5",
  warm: "#A8D5E4",
  violet: "#80C7DE",
  gold: "#E9C66B",
  positive: "#5DBA9B",
  danger: "#E97E92",
  shadow: "#78AFC1",
  // 新语义名
  coral: "#F2A7BA",
  coralD: "#E98CA7",
  lav: "#B6D9E7",
  lavD: "#8FCBDD",
  water: "#6CC9DF",
  waterD: "#48B4D1",
  goldLt: "#F9E7AC",
  ink: "#091116",
  soft: "#7896A5",
  cream: "rgba(239,249,252,0.72)",
  warn: "#DEA94E",
  glassBg: "rgba(255,255,255,0.46)",
  glassBorder: "rgba(255,255,255,0.32)",
} as const;

const dark = {
  bg: "#0F202B",
  surface: "#172E3B",
  surfaceMuted: "#1E3947",
  border: "#315261",
  fg: "#EEF9FC",
  fgMuted: "#9EB9C5",
  aqua: "#78CEE5",
  warm: "#86BFD1",
  violet: "#75C4DC",
  gold: "#F0D27C",
  positive: "#73CDB0",
  danger: "#F29AAF",
  shadow: "#07141B",
  coral: "#F4B4C4",
  coralD: "#EFA0B6",
  lav: "#9BCDDD",
  lavD: "#7FBBD0",
  water: "#86D9EA",
  waterD: "#64C4DD",
  goldLt: "#F8E6AE",
  ink: "#EEF9FC",
  soft: "#9EB9C5",
  cream: "#0F202B",
  warn: "#E7B95E",
  glassBg: "rgba(23,46,59,0.78)",
  glassBorder: "rgba(205,238,247,0.16)",
} as const;

export type Tokens = { [K in keyof typeof light]: string };

export function useTokens(): Tokens {
  const scheme = useColorScheme();
  return scheme === "dark" ? dark : light;
}

export const palettes = { light, dark };

/** 参考手写稿的展示字体：只用于品牌、页面标题和图片主标题。 */
export const displayFont =
  Platform.select<string>({
    ios: "HanziPen SC",
    android: "serif",
    web: '"HanziPen SC", "Hannotate SC", "Kaiti SC", STKaiti, KaiTi, cursive',
    default: "serif",
  }) ?? "serif";

/** 图片本身只保留乳白内泛光；标题使用紧凑黑气泡承载，避免大面积遮住画面。 */
export const imageTitleWashColors = [
  "rgba(255,255,255,0)",
  "rgba(255,255,255,0.12)",
  "rgba(255,255,255,0.34)",
] as const;
export const imageTitleInk = "#FFFFFF";
export const imageTitleMuted = "rgba(255,255,255,0.72)";
/** 乳白 wash 或浅色独立标签上的深色文字，不随黑气泡反转。 */
export const imageTextOnLightInk = "#0C0C0C";
export const imageTextOnLightMuted = "rgba(0,0,0,0.62)";
export const imageTextBubble = {
  backgroundColor: "rgba(5,8,10,0.82)",
  borderRadius: 7,
  borderWidth: 1,
  borderColor: "rgba(255,255,255,0.16)",
  paddingHorizontal: 6,
  paddingVertical: 4,
} as const;
export const imageTextBubbleCompact = {
  backgroundColor: "rgba(5,8,10,0.78)",
  borderRadius: 6,
  borderWidth: 1,
  borderColor: "rgba(255,255,255,0.14)",
  paddingHorizontal: 5,
  paddingVertical: 3,
} as const;

/** 卡片只保留白色细边与内描边；所有光感都由图片内部的 WhiteEdgeWash 承担。 */
type SoftCardEdgeStyle = {
  borderRadius: number;
  borderWidth: number;
  borderColor: string;
  shadowColor: string;
  shadowOffset: { width: number; height: number };
  shadowOpacity: number;
  shadowRadius: number;
  elevation: number;
  boxShadow?: string;
};

export function softCardEdge(radius = 20): SoftCardEdgeStyle {
  return {
    borderRadius: radius,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.92)",
    shadowColor: "transparent",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
    ...(Platform.OS === "web"
      ? ({
          boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.55)",
        } as const)
      : null),
  };
}

/** 图片专用细黑框；无外投影，内泛光由 WhiteEdgeWash 单独绘制。 */
export function imageCardEdge(radius = 20): SoftCardEdgeStyle {
  return {
    borderRadius: radius,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.72)",
    shadowColor: "transparent",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
    ...(Platform.OS === "web"
      ? ({ boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.18)" } as const)
      : null),
  };
}

/** 品牌渐变预设(配合 expo-linear-gradient 的 colors 属性)。 */
export const gradients = {
  sweet: ["#91D2E4", "#70BBD3"], // 主 CTA
  tide: ["#D4EFF6", "#7CC9E0"], // 信息/图标
  gold: ["#FFE9A8", "#F4C95D"], // 会员/金
  holo: ["#F4D884", "#F2B2C3", "#B8DCE9", "#72C8DE"], // SSR 幻彩
  abyss: ["#24485E", "#173447", "#0B1D2A"], // 抽卡深海场景
  tideSky: ["#F8FDFF", "#E2F4F9", "#CFEAF3", "#EAF8FB"], // 全站冰雾水色画布
} as const;

/** 统一的柔和阴影(亮色用紫调 shadow token，暗色近黑)。Web 转 box-shadow，原生用 shadow/elevation。 */
export function shadow(t: Tokens, level: "sm" | "md" | "lg" = "md") {
  const cfg = {
    sm: { h: 3, r: 12, o: 0.025, e: 0 },
    md: { h: 7, r: 22, o: 0.04, e: 1 },
    lg: { h: 12, r: 32, o: 0.055, e: 2 },
  }[level];
  return {
    shadowColor: t.shadow,
    shadowOffset: { width: 0, height: cfg.h },
    shadowOpacity: cfg.o,
    shadowRadius: cfg.r,
    elevation: cfg.e,
  };
}
