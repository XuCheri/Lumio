# Expo 固定版本补丁

## DOM 启动握手

`expo@56.0.12.patch` 修复在 Android Fabric 视图／DOM 监听器尚未就绪时发送属性的竞争问题。本机原生回归曾因此出现 `DomWebView.injectJavaScript`、`view with tag ...` 未处理拒绝，阻断水印编辑页面。

补丁由 pnpm `patchedDependencies` 固定应用：DOM 注册属性监听后发送 `$$dom_ready`；原生包装器此前保留当前属性，收到就绪消息才发送最新值。页面重新加载时再次等待握手。未捕获并忽略一般桥接错误，也未更换图像渲染实现。

参考 [Expo 上游问题 49173](https://github.com/expo/expo/issues/49173) 和[待合并修复 49257](https://github.com/expo/expo/pull/49257)。这是针对本项目固定版本的回补，并非声明当前官方发行版已解决问题。升级 Expo 时先核实上游是否已包含等效逻辑，再移除补丁和相应配置。

`node --test tests/mobile-runtime/expo-dom.test.mjs` 直接加载已安装的 Expo 源码，使用可控 hook 和原生视图替身检查：就绪前不发送、握手发送最新属性、后续更新、重新加载及监听注册顺序。它不能代替真实 Fabric 验收；`pnpm test:mobile-native` 会先执行这三个检查，再验证原生模块和双平台 Hermes。完整 Android 冷启动、绘制、出图及保存由原生功能旅程覆盖。

三个生产 Dockerfile 的依赖层均复制补丁目录，其构建上下文仅放行 `*.patch`。本机配置、私钥及验证日志不进入镜像。

## Android 选图返回时的 ReactInstance 等待

`expo@56.0.12.patch` 同时修复 `ReactActivityDelegateWrapper.onActivityResult` 在进程回收后过早转交回调的问题。`loadAppReady` 只保证 delegate 已能开始加载，不保证 ReactContext 存在；本机日志已记录 React Native 因 context 尚未就绪而丢弃取消结果。

包装器保留原有生命周期互斥顺序，等待 `ReactHost.start()` 返回的初始化任务成功后转交一次。`start()` 复用当前 host 的初始化任务，不重新挂载 surface；没有使用 `currentReactContext != null` 作为快捷判断，因为 context 会先于原生模块初始化完成而被发布。

公开 `TaskInterface` 只有阻塞等待接口，因此使用 `runInterruptible(Dispatchers.IO)` 在后台等待；主线程保持可运行，Activity 销毁会取消协程并中断等待。任务取消或失败不会被当成就绪，初始化错误继续抛出，没有屏蔽 React Native 的异常或重新制造结果。`onCreate` 在同一互斥锁内先启动加载；ReactHost 的初始化不依赖后续 `onResume`，等待不会阻塞 context 创建。完整冷启动交付仍须用下述原生旅程和日志验证。

## Android 选图待领取结果与就绪通知

`expo-image-picker@56.0.19.patch` 保存进程回收后的成功、取消和错误结果，并由 `getPendingResultAsync` 原子地领取一次。新的选图开始时清除上一轮未领取结果，防止串单。fallback 先保留结果，再发出 `onPendingResultAvailable`；JS 应先订阅此事件，再读取已有结果，并在事件到达时继续读取，避免固定延时的一次查询早于原生结果。

事件只是结果可读取的提示，结果内容仍由原有 pending API 返回。若 JS 尚未监听，保留的结果仍可主动读取；取消返回 `canceled: true`，错误保持异常语义。

`expo-modules-core@56.0.17.patch` 配套保留已启动请求、使用稳定合约键，并在结果派发前恢复注册表，支持同一进程 Activity 重建和冷进程 fallback。它与选图结果和包装器等待共同组成恢复链路，升级时须一起核对。

## 验证与升级

运行 `pnpm test:android-recovery`：通过 `tests/native/activity-result-tests.gradle` 将仓库的 Kotlin/Robolectric 测试加入**已安装补丁的真实依赖源码**，覆盖注册表恢复、成功/取消/错误待领取结果、通知时可立即消费、冷启动与提前发布 context 时的等待、已就绪任务、销毁中断、多结果顺序及初始化失败/取消。入口为 `scripts/test-android-recovery.mjs`，XML 证据输出到 `out/verification/android-picker-recovery/`。这些是可控原生单元测试，不能据此声明模拟器或真机旅程已通过。

真实选图、进程回收、取消后恢复与图片渲染使用 `pnpm test:android-native -- --inputs-only`，并核对连续 logcat 与旅程产物；最终通过状态以该次验证报告为准。

升级 Expo、ImagePicker 或 React Native 时，先检查上游是否已经提供等效恢复及就绪行为，重跑以上测试，再决定重做或移除补丁。保留其他仍必要的补丁段（尤其 Expo DOM 握手）；通过 `pnpm patch` / `pnpm patch-commit` 更新源文件、补丁和锁文件哈希，安装后重新构建 APK，避免只测试旧二进制。不要直接修改 `node_modules` 后遗漏补丁与锁文件。
