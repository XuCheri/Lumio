# @lumio/mobile — Expo 应用（iOS / Android / H5）

一套代码，三端运行。买家 App + 画师台。

## 本地运行（H5 先行）
```bash
pnpm install                 # 在仓库根执行
pnpm --filter @lumio/mobile web   # 浏览器打开 H5
# 或：pnpm --filter @lumio/mobile dev  然后按提示选 web / iOS / Android
```

> 首次安装后，若 Expo 提示版本不匹配，运行 `pnpm --filter @lumio/mobile exec expo install --fix` 对齐 SDK 版本。

## 结构
- `src/app/(tabs)/` — 四大模块：首页扭蛋(index) / 社区(community) / 水印坊(watermark) / 我的(profile)
- `src/components/ui.tsx` — 画廊式 UI 原子组件（NativeWind）
- `src/theme/tokens.ts` — 颜色 token（与 `global.css` CSS 变量一致，含暗色）
- `src/lib/api.ts` — **mock API 接缝**：现返回本地 mock，接后端时只换实现，UI 不动
- `src/lib/query.ts` — TanStack Query 客户端

## 技术
Expo SDK 56 · Expo Router · **NativeWind v5 + Tailwind v4**（react-native-css；CSS 变量语义色 + 系统暗色；metro `globalClassNamePolyfill: true`）· TanStack Query · expo-image · lucide。

> 样式说明：v5 不用 nativewind babel preset；CSS 走 `@tailwindcss/postcss`（`postcss.config.mjs`）；语义色 token 在 `global.css` 的 `@theme` + `@media (prefers-color-scheme)`。
