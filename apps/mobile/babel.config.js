module.exports = function (api) {
  api.cache(true);
  // NativeWind v5 + Tailwind v4 不再需要 nativewind babel preset。
  // babel-preset-expo (SDK 56) 自动处理 reanimated/worklets。
  return {
    presets: ["babel-preset-expo"],
  };
};
