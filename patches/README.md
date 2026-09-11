# Expo DOM 启动握手

`expo@56.0.12.patch` 修复在 Android Fabric 视图／DOM 监听器尚未就绪时发送属性的竞争问题。本机原生回归曾因此出现 `DomWebView.injectJavaScript`、`view with tag ...` 未处理拒绝，阻断水印编辑页面。

补丁由 pnpm `patchedDependencies` 固定应用：DOM 注册属性监听后发送 `$$dom_ready`；原生包装器此前保留当前属性，收到就绪消息才发送最新值。页面重新加载时再次等待握手。未捕获并忽略一般桥接错误，也未更换图像渲染实现。

参考 [Expo 上游问题 49173](https://github.com/expo/expo/issues/49173) 和[待合并修复 49257](https://github.com/expo/expo/pull/49257)。这是针对本项目固定版本的回补，并非声明当前官方发行版已解决问题。升级 Expo 时先核实上游是否已包含等效逻辑，再移除补丁和相应配置。

`node --test tests/mobile-runtime/expo-dom.test.mjs` 直接加载已安装的 Expo 源码，使用可控 hook 和原生视图替身检查：就绪前不发送、握手发送最新属性、后续更新、重新加载及监听注册顺序。它不能代替真实 Fabric 验收；`pnpm test:mobile-native` 会先执行这三个检查，再验证原生模块和双平台 Hermes。完整 Android 冷启动、绘制、出图及保存由原生功能旅程覆盖。

三个生产 Dockerfile 的依赖层均复制补丁目录，其构建上下文仅放行 `*.patch`。本机配置、私钥及验证日志不进入镜像。
