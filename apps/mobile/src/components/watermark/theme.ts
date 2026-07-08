/**
 * 水印编辑器固定深色主题（参考美图秀秀：深色画布让图片跳出来）。
 * 编辑器不跟随 App 明暗主题，始终深色——照片编辑器通用做法。
 */
export const E = {
  screen: "#141019", // 屏幕底
  chrome: "#1E1830", // 顶栏 / 上下文条 / 工具栏
  canvas: "#0C0912", // 画布背景（近黑）
  panel: "#241C38", // 面板 / 底部抽屉
  chip: "#2E2646", // 按钮 / 药丸底
  track: "#37304F", // 滑杆轨道
  border: "#3A3350",
  text: "#F2ECFB",
  muted: "#9E93B8",
  accent: "#FF6FA0", // 品牌珊瑚粉
  violet: "#C7B4F8",
  water: "#7EE3E8",
  danger: "#FF7A7A",
} as const;
