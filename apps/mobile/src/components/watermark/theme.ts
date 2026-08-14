/**
 * 水印编辑器固定深色主题（参考美图秀秀：深色画布让图片跳出来）。
 * 编辑器不跟随 App 明暗主题，始终深色——照片编辑器通用做法。
 */
export const E = {
  screen: "#0B141A", // 屏幕底
  chrome: "#111F28", // 顶栏 / 上下文条 / 工具栏
  canvas: "#071015", // 画布背景（近黑）
  panel: "#172B35", // 面板 / 底部抽屉
  chip: "#203842", // 按钮 / 药丸底
  track: "#294752", // 滑杆轨道
  border: "#315563",
  text: "#EFF9FC",
  muted: "#91ACB8",
  accent: "#6AB6D1", // 冰蓝品牌强调
  violet: "#8FCBDD",
  water: "#86D9EA",
  danger: "#FF7A7A",
} as const;
