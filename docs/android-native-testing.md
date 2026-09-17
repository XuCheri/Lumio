# Android 安装与系统图片流程测试

T12e，2026-09-10。`pnpm test:android-native` 构建并安装 Android debug APK，在专用模拟器内通过真实界面执行操作，连接独立 PostgreSQL、API、MinIO 和出图 Worker。调试 JavaScript 来自当前 checkout 的 Metro；这不是商店签名包，也不代表 iOS 或真机验收。

## 工具与启动

先使用项目 `.nvmrc` 指定的 Node 22，与 CI／生产主版本一致。本轮使用独立 Node 22.23.2；macOS 上 Node 24.15.0 曾在测试环境准备阶段抛出 `setTypeOfService EINVAL`，不能把该次运行算作通过。

需要 JDK 17、Android SDK 36、Build Tools 35／36、NDK 27.1.12297006、CMake 3.22.1、platform-tools、Android Emulator，以及 API 36 的 Google APIs 系统镜像。通过 `JAVA_HOME`、`ANDROID_HOME` 指定已安装的工具链；本机也支持项目 `out/toolchains/` 下的隔离工具。系统镜像架构必须与 `LUMIO_ANDROID_ABI` 一致：Apple Silicon 使用 `arm64-v8a`，Linux CI 使用 `x86_64`。

先启动专用模拟器，名称必须以 `lumio_native_` 开头。本测试会清除该模拟器中 `com.lumio.app` 的测试数据，因此不能使用日常开发设备。脚本拒绝物理设备或其他名称的模拟器。测试库名称必须是 `lumio_test` 或 `lumio_test_*`，不会回退到开发机的 `DATABASE_URL`。

```bash
export JAVA_HOME=/path/to/jdk17
export ANDROID_HOME=/path/to/android-sdk
export LUMIO_ANDROID_SERIAL=emulator-5570
export LUMIO_ANDROID_ABI=arm64-v8a
export TEST_DATABASE_URL=postgresql://USER:PASSWORD@127.0.0.1:PORT/lumio_test_android
pnpm test:android-native
```

使用独立 ADB server 时另设 `LUMIO_ANDROID_ADB_PORT`，默认 5037。启动好的模拟器及数据库由调用者负责关闭；测试脚本管理它自己启动的 API、存储、Worker、Metro 和合成账号，结束清理进程、素材、媒体库测试图片和端口反向映射。3411／8081 已占用会直接失败，不复用或停止用户原有服务。

对象存储默认由 Docker 启动固定镜像。Docker 不可用时，可显式设置 `LUMIO_TEST_MINIO_BIN=/absolute/path/to/minio` 使用已安装的本地 MinIO；测试仍实际写入 S3 对象、运行 Worker 和核对 PNG。该模式为每次测试新建私有临时目录、随机回环端口和合成凭证，结束只停止自身子进程并删除自身数据。PostgreSQL 也可以使用独立本地实例，但仍须指定专用测试库；不能指向开发或生产数据库。记录本地 MinIO 的实际版本，这种功能验证不替代固定 Linux 镜像和部署检查。CI 继续使用固定 Docker 镜像。

本地 PostgreSQL 需与容器一样使用 UTC 会话时区，连接后用 `SHOW TimeZone` 核对。新建专用库时可执行 `ALTER DATABASE lumio_test_android SET timezone TO 'UTC'`，再建立测试连接。Prisma 当前 `DateTime` 为无时区时间戳，不能沿用 macOS 初始化得到的 `Asia/Shanghai`；否则 Worker 将 UTC 租约／重试时间与数据库本地 `NOW()` 比较，会提前领取。生产数据库的 UTC 配置同样属于部署验收项；不要直接对有业务数据的数据库更改时区来替代数据审计。

只构建 APK 可执行 `pnpm build:android:debug`。只有 JavaScript／测试脚本变化、且已确认原生依赖与 APK 一致时，可执行 `node scripts/test-android-native.mjs` 定向复验；最终工作包应使用完整入口。首次 Gradle 构建会下载官方依赖，工具链、缓存、原生生成工程及 APK 均不提交 Git。

仅诊断新增绘制链路时可执行 `node scripts/test-android-native.mjs --paint-only`，结果写入 `out/verification/android-native/journey-paint/`。这个模式只检查选图进程恢复、取消恢复及四个绘制步骤，报告会明确注明不等于完整原生回归。它依然需要与当前源码匹配的 APK、服务构建、专用模拟器和测试数据库。

仅诊断创作者替换项时可执行 `node scripts/test-android-native.mjs --inputs-only`，结果写入 `out/verification/android-native/journey-inputs/`。它检查固定署名、必填平铺文字／LOGO、未保存配置及套用输入在选图进程回收后的恢复、云端保存／冷启动重开，以及 Worker 成品和真实相册 PNG。定向模式不能同时启用，也不替代完整旅程；完整入口包含这四项新检查。文字证据核对持久任务中的替换值和不可变源配方，像素检查只验证 LOGO 替换，不将它表述为文字视觉验收。

仅诊断账号资料时可执行 `node scripts/test-android-native.mjs --profile-only`，结果写入 `out/verification/android-native/journey-profile/`。通过实际控件修改昵称／签名、取消及重新选头像、回收后台进程、恢复未保存资料、保存、冷启动、移除头像与换账号。HTTP 只观察账号及图片，不替代界面提交；另解码实际公开 WebP，核对 512×512、裁切后像素和移除后的 404。本模式不执行完整水印回归，执行结果见[本包验证记录](verification/2026-09-14-account-profile.md)。

仅诊断作者固定商品版本时可执行 `node scripts/test-android-native.mjs --product-trial-only`，结果写入 `out/verification/android-native/journey-product-trial/`。通过实际商品列表选择旧 v1，在 LOGO 选图期间回收进程并恢复底图／文字，再提交真实 Worker、保存相册和切号检查；任务来源、相册字节、红色 v1 标记／绿色 LOGO／灰色底图像素由观察器核对。完整入口也包含这四项检查，执行结果见[作者试运行验证](verification/2026-09-18-watermark-product-trials.md)。

本人订单与账本使用独立的 `node scripts/test-android-native.mjs --finance-only`，结果写入 `out/verification/android-native/journey-finance/`。它创建仅用于隔离测试库的两名账号及历史订单／流水，通过 Android 控件完成登录、钱包与订单分页、历史金额／余额、会员赠钻跳转、返回刷新及切号越权检查，结束后核对账务数据完全不变。该模式不创建水印任务或媒体，不包含在默认水印完整旅程中，不能与其他定向标志混用。实际执行证据见[本人订单验证](verification/2026-09-18-account-finance.md)。

专用模拟器应先开启开发者选项及 ADB。入口会检查开发者选项为开启状态，避免测试最后恢复为关闭状态时切断连接，造成其余清理和出图核验无法完成。

原生入口先读取本机 Expo 的 Android manifest，按其 `launchAsset.url` 完整编译开发包并写入 `metro-bundle.json`，再创建测试账号和启动界面旅程；只接受同源本地地址和 JavaScript 响应。首次编译耗时不占用登录页等待时间，界面断言及失败保留机制不变。

原生测试的 HTTP 观察器使用独立测试账号会话。读取返回 401 时只重新登录同一账号并重试一次，严格校验用户 ID 与手机号；第二次 401、其他错误及身份错配仍失败。不会改动 App 会话、延长服务端令牌有效期或替代界面提交。

测试清除专用模拟器中的 App 测试数据后，在首次启动前设置 React Native 的 `debug_http_host` 为 `127.0.0.1:8081`，让脚本包、Expo HMR 和进程恢复均走本次 `adb reverse`。使用 Debug App 自己的偏好文件，不修改受保护的系统属性；结束先停止 App 再删除本次调试配置。不会通过关闭 LogBox 或屏蔽连接警告让测试通过。

每轮开始将该模式的旧输出移入 `out/verification/android-native/archive/`，当前目录只包含本轮证据。`native.log` 连续记录 Activity／进程回收及选图结果交付日志，避免失败后仅取日志尾部漏掉冷启动期间的错误；日志采集进程随测试结束清理。

所有模式共用 `.native-journey.lock`，重复启动直接拒绝。只有拿到本轮锁且端口空闲，才归档旧输出；被拒绝的进程不会删除另一轮的夹具。正常退出会释放自己的空锁；若进程被强制杀死留下锁，先核实原测试及其服务均已结束，再移除该空目录，不自动接管未知进程。

模拟器保持正常动画比例；将 `transition_animation_scale` 设为 0 会触发 Reanimated 开发版警告，LogBox 浮层可能遮住工具栏。本测试依赖可见状态等待，不屏蔽运行时警告，也不通过重复点击绕过遮挡。检测到 Android 系统崩溃／ANR 对话框时立即失败并保存现场，不把其误报为页面缺少按钮，也不自动关闭弹窗。只有确认本次运行失败且专用模拟器异常时才重启该模拟器，正常运行中的观察超时不触发重启。

Android 36 的 UIAutomator 命令可能在退出时遇到 Binder 错误。驱动每次读取先清理旧 XML，读取命令失败时记录诊断并最多重试一次；不重试任何点击、登录、保存或提交动作，实际 ANR 对话框仍立即失败。

## 检查范围

完整旅程包含以下检查点，任一步失败均返回非零退出码。绘制包的实际验证状态见[绘制验证记录](verification/2026-09-10-replayable-paint.md)，新增购买入口检查见 [T07b 验证](verification/2026-09-12-apple-purchase-client.md)，头像／签名检查实际执行状态见[账号资料验证](verification/2026-09-14-account-profile.md)：

1. 私有流程深链要求真实登录，成功后回到原流程。
2. 打开系统照片选择器并取消，导出按钮保持不可用，仍可重新选图。
3. 实际启用 Android“Don’t keep activities”，选图时回到桌面并确认 MainActivity 已销毁，再从最近任务返回选择器；结果回到原流程。
4. 选择 3000×2000 JPEG，经 App 缩放为 2560×1707，真实上传并由独立 Worker 完成出图。
5. 在原生 App 打开私有成品预览。
6. 点击相册保存，查询 Android MediaStore，拉取实际新增的 PNG。
7. 打开系统分享并取消，不误报保存成功，也不额外生成相册文件。
8. 强制关闭并重启 App，恢复当前账号及服务端出图历史。
9. 旧页面被系统销毁、PID 保持不变时，新编辑器链接打开正确页面。
10. 通过 App 内导航离开页面后，再次发送相同 URL 的新 Intent，仍能重新打开目标。
11. 从最近任务普通返回时，保留当前水印坊页面，不重放旧的启动链接。
12. 从水印坊按钮进入编辑器，选图时销毁 Activity 并通过 `am kill` 回收后台进程，确认原进程消失；返回系统选择器选图后，新进程恢复实际底图及其尺寸。
13. 绘制画笔和模糊后更换底图，再次回收后台进程并取消选择；原底图及两步笔画保留。
14. 绘制后取消并重开，确认未保存笔画；再用真实触摸绘制画笔和模糊路径，撤销／重做后从编辑器导出实际 PNG。
15. 将刚绘制的流程保存到云端，读取持久化配方，确认存在笔画而没有原始参考图片。
16. 冷启动重开云端流程，选择另一张不同宽高比的图片，重放并再次导出本地 PNG。
17. 从该流程提交真实 Worker 任务，再次保存实际相册成品。
18. 创作固定署名、必填平铺文字和 LOGO，未保存时选图、回收进程并取消，完整配置仍保留。
19. 保存到云端并冷启动重开，固定署名没有可替换槽，文字和 LOGO 的名称、必填要求及私有素材保持正确。
20. 套用时分别验证缺少文字、空白文字、缺少 LOGO 均不可导出；选 LOGO 期间回收进程，原底图及已填文字保留。
21. 使用新署名及 LOGO 提交真实 Worker 任务，持久任务保存正确替换值，相册实际 PNG 与私有成品一致且包含新 LOGO 像素。
22. Android 充值及会员页明确禁用未开放渠道；结束后直接核对两个真实测试账号的数据库，订单、流水及钻石均为零，不出现开发赠钻。
23. 退出后仍停留个人中心；进入出图历史并登录第二个真实测试账号后回到历史页，不能看到前一账号的任务或套用其私有草稿。
24. 头像系统选图取消后保留服务端资料，并可重新选择。
25. 编辑昵称与签名后选择头像，实际回收 App 进程；恢复未保存资料和私有预览，不自动发布。
26. 点击保存后云端资料更新，公开头像返回实际 WebP；解码检查尺寸、元数据和选中图片的裁切像素。
27. 冷启动后恢复云端资料，移除头像在点击保存后生效，旧公开地址返回 404。
28. 第二个真实账号不继承前一账号的头像或签名。
29. 作者从商品列表选择固定 v1，同时确认其可变草稿已经是 v2。
30. 固定商品页面填写底图与文字，在系统 LOGO 选图期间实际回收 App 进程；恢复后保留商品版本和输入。
31. 固定商品任务经过真实 Worker 后保存实际 PNG 到相册，核对 v1 标记、替换 LOGO、底图和持久任务中的文字。
32. 第二个账号没有前一作者的商品记录，直接打开其私有版本也无法试运行。

最后逐字节比较相册 PNG 与 Worker 私有成品，并使用 Sharp 解码检查尺寸、原图背景、笔画及模糊像素；换图后的模糊必须使用新图片颜色，两次本地编辑器导出也分别解码检查。仅出现成功提示不能算通过。截图和失败 logcat 保存在 `out/verification/android-native/journey/`；`result.json` 只在全部通过后生成，包含源码提交、是否有未提交改动、APK SHA-256 及图像核对结果。夹具口令文件会清理，报告、APK 和截图均留在 Git 忽略目录。

## 原生兼容修复

- 明确安装 Expo 56 对应的 Metro Runtime 和 Babel preset，修复旧版 runtime 导致的启动崩溃；SVG 版本与当前 Expo 原生依赖清单对齐。
- Android 启动画面补齐透明 drawable，修复实际 Gradle 打包时缺少 `splashscreen_logo` 的错误。
- Expo fetch 上传使用拥有 `bytes()` 的 File，不能传只有 `uri/name/type` 的对象。
- 私有图片响应通过 `arrayBuffer()` 写入自有缓存 File，保留正确类型并在读取／保存／迟到账号响应后释放；避免 Expo `Response.blob()` 调用 RN 不支持的二进制构造函数。
- 选择页明确展示处理尺寸，移除尚未实现的盲水印说明；登录协议和导出操作增加明确的无障碍角色及状态。

CI 已加入独立 `android-functional` job，使用相同完整入口并纳入同提交部署门禁。远端实际执行情况以本包[验证记录](verification/2026-09-10-android-native.md)为准。

绘制与导出的原生完成消息采用单向协议；关闭 WebView 后不再发送异步 action 的回传，修复实际验证中发现的 `DomWebView.injectJavaScript` 已销毁视图错误。失败不通过隐藏 LogBox 绕过。

## 尚未覆盖

iOS 原生安装、真实 iPhone／Android 手机、商店签名包、真实支付、HEIC 方向和透明 Logo 的设备验证、拒绝权限后的设置恢复、磁盘不足及完整原生创作工具仍需后续验收。当前测试应用自己的私有草稿和本人商品固定版本，不授予买家购买授权，也不等于扭蛋打码交付已完成。

Android Activity／进程回收恢复见[选图恢复验证](verification/2026-09-12-android-picker-recovery.md)。新深链、重复相同链接、普通返回和 UI 导航后的进程恢复，见[页面恢复验证](verification/2026-09-12-android-activity-links.md)。当前绘制场景从水印坊按钮进入编辑器，随后实际触发选图期间的进程回收；不再以冷启动到编辑器作为前置条件。
