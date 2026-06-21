const { getDefaultConfig } = require("expo/metro-config");
const { withNativeWind } = require("nativewind/metro");
const path = require("path");

const config = getDefaultConfig(__dirname);

// monorepo：从仓库根解析依赖
const workspaceRoot = path.resolve(__dirname, "../..");
config.watchFolders = [workspaceRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(__dirname, "node_modules"),
  path.resolve(workspaceRoot, "node_modules"),
];

// NativeWind v5 + Tailwind v4：CSS 经 postcss(@tailwindcss/postcss) 处理，
// global.css 在代码里 import，无需 input。
// globalClassNamePolyfill: true —— 允许在任意 RN 组件上直接用 className（web 式写法）。
module.exports = withNativeWind(config, {
  inlineVariables: false,
  globalClassNamePolyfill: true,
});
