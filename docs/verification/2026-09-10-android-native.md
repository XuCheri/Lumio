# T12e：Android APK 与系统图片流程验证

日期：2026-09-10。基于 `295a8cb`，分支 `codex/android-native-verification`。功能范围与运行方法见[Android 测试说明](../android-native-testing.md)。本包没有完成水印购买授权、真实支付、扭蛋打码交付或生产部署。

## 实际运行结果

- 本机 macOS Apple Silicon，项目内 Corretto JDK 17、Android SDK 36／NDK 27.1、Android 16 Google APIs ARM64 模拟器。实际 APK 构建、安装和启动成功；调试 JavaScript 由本 checkout 的 Metro 提供。它不是独立商店包，也没有 iOS 或实体手机验收。
- 最终完整 `pnpm test:android-native` 通过全部 **8 个界面检查点**：真实登录并恢复私有深链、系统选图取消、大图归一化与上传／Worker 出图、私有预览、系统相册保存、分享取消、冷启动会话恢复、第二账号隔离。
- 相册实际 PNG 为 **2560×1707、90,368 字节**，与私有 Worker 成品逐字节一致；Sharp 解码验证原图背景与红色水印像素。已查看原生预览、相册保存结果及越权拒绝截图。没有用成功提示替代实际文件检查。
- APK 为 ARM64 debug，**88,358,966 字节**；SHA-256：`1ea78b10b6f9b3b4c09c0b5baac0104d060e3d31611d2b3fdeba7363a1d717ee`。报告记录基线提交及 `dirty: true`，功能执行针对本包未提交工作区；该 SHA-256 仅标识 APK，JavaScript 来源另行记录。
- 移动端单元 **45 项**通过，其中原生文件 17 项使用 OS mock；覆盖实际上传 File 的可重复字节读取，以及不用 RN Blob 构造函数读取／释放响应文件。它们与模拟器测试分别计数。
- 部署保护 **32 项**通过，`android-functional` 已加入两个部署工作流所依赖的完整 CI 门禁。
- 双平台 CNG 权限和 Hermes 构建通过：iOS 7,318,460 字节／50 份资产；Android 7,542,993 字节／54 份资产。这不是 iOS 安装验收。
- 冻结锁文件离线安装通过，无包下载；Expo 离线依赖检查报告匹配，工具同时提示离线校验不保证远端最新兼容性。
- 最终全工作区类型检查 6 个任务、现有 lint 2 个任务通过；完整 H5 回归 **27 条全部通过**，耗时 7.0 分钟，0 失败、0 跳过。本次是同一轮完整通过，包括真实水印素材／成品、跨设备、审核和账号隔离。

## 失败、原因和修复

1. 实际 Gradle 打包缺少 `splashscreen_logo` drawable；通过 Expo 支持的 Android 启动画面配置补透明资源，未修改生成依赖源码。
2. 初次原生调试启动无法加载脚本：Metro 只监听 IPv6，而 ADB 反向映射连接 IPv4；测试启动器明确使用 IPv4。随后发现 Babel preset 未直接声明及旧 Metro Runtime 4 与 Expo 56 混用，修正直接依赖和锁文件后实际启动成功。
3. 上传报 `Unsupported FormDataPart implementation`。原 URI 描述对象不能被 Expo fetch 序列化，改为真实 File，并验证字节可读及请求期间文件存活。
4. 成品预览报 RN 不支持从 ArrayBuffer 构造 Blob。原生响应改为写入自有缓存 File，读取 base64 后释放；真实预览与相册出图复验通过。
5. 首次测试定位把无障碍按钮和其 Text 子节点都当作目标。定位器优先使用明确命名的控件，仍拒绝多个同名控件。
6. 并行 Hermes 构建期间出现 ADB dump／截图超时；保留失败证据，检查恢复响应及清理后，最终完整原生旅程顺序执行通过。后续失败截图采集异常单独记录，避免掩盖最初错误。
7. 冷启动因合成测试账号英文昵称超过 16 字而被 AuthUser 契约拒绝。定向诊断确认后修正测试数据，并在夹具创建后先校验账号契约；没有放宽产品昵称校验。临时应用诊断代码已移除，最终冷启动及隔离检查通过。

失败归档位于 `out/verification/android-native/failures/`，最终通过证据为 `journey/result.json`、`saved-image-verification.json`、`saved-result.png` 和截图。日志保存在 `native-verified.log` 等文件。它们及工具链、APK 都不提交 Git。

收尾已关闭本次模拟器和独立 ADB server，清理 API／Metro／Worker／MinIO、合成账号、媒体库图片及专用测试 PostgreSQL；3411、3422、8081、5038、55293 端口均已关闭。用户原有 `lumio-auth-postgres-1` 保留运行。

## 远端与交付边界

本轮只读复核前一提交 `295a8cb` 的 [CI 34409648254](https://github.com/XuCheri/Lumio/actions/runs/34409648254)：5 个 job 均失败且步骤为空。GitHub 明确提示账户支付失败或 spending limit 需要提高；不是测试执行后失败。本包推送后的实际 CI 状态以交付回复中的新运行记录为准，不能由本地 ARM64 模拟器通过推断 Linux x86_64 CI 已通过。

最新后续开发未部署到服务器，生产合并／部署仍保留此前自动审批要求明确确认的边界。用户原有 `output/` 申请资料不纳入提交。iOS 原生、实体手机、商店签名、真实支付／短信、Activity 回收、磁盘不足、完整原生编辑器和生产对象存储仍未验收。
