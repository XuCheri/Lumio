/**
 * 字体 id → CSS font-family 栈（预览与 canvas 导出共用，保证两端字体一致）。
 * MVP 用系统字体栈；正式版换自托管子集字体（方案 §3.4）。
 */
export const FONT_STACK: Record<string, string> = {
  sans: '-apple-system, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
  serif: 'Georgia, "Songti SC", "SimSun", serif',
  round: '"PingFang SC", "Yuanti SC", system-ui, sans-serif',
};

export const fontFamily = (fontId: string): string =>
  FONT_STACK[fontId] ?? FONT_STACK.sans!;
