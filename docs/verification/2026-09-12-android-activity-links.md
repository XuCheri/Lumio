# Android 页面重建后的外部链接

2026-09-12，分支 `codex/android-link-recovery`，基于 `9dab90ab23e5f6703ecbca82fd38c5a59122b331`。本包处理 T12 的 Activity 重建导航缺陷，不代表 App、后台、后端整体已完成或生产已更新。

## 问题与实现

旧版 APK 在真实登录后停留“我的云端出图”，启用 Android 开发者选项的页面销毁后回到桌面。日志确认 MainActivity 已销毁而 PID 未变；再打开编辑器链接，40 秒后仍停在旧页面。基线 APK SHA-256 为 `394dae0e8b4b67553739a6a8cfeebb2291b3954fbe158750d6ffd584474040b4`，失败截图、事件和完整日志保存在 `out/verification/android-link-recovery/baseline/`。

实际回调顺序为：使用旧启动 Intent 的 `onCreate` → 携带新 URL 的 `onNewIntent` → 新 Router 就绪。在前两个回调间假定普通 URL 事件已能被监听，会丢失新请求；只比较 URL 字符串也无法识别再次打开同一地址。

新增本地 Expo Android 模块，通过任务 ID 区分同一任务的历史启动 Intent 和存活 ReactHost 中的新任务。Router 未就绪时保留最新的新 Intent；导航容器就绪后原子领取一次。普通前台链接仍走原生 URL 事件；同任务普通重建不重新打开旧地址。生命周期监听器仅弱引用 Activity。

完整设备回归进一步发现：进程死亡后，Android 仍可能携带最早的启动地址，导致编辑器选图结果只能从其他页面的恢复入口领取。现在将当前 Router 地址保存到系统实例状态 Bundle，并通过 CNG 插件在 React 加载前恢复地址。仅复制路由和启动 URI／action 字符串，不复制图片或会话存储；保持 `super.onCreate(null)`，避免恢复陈旧 RN fragment。新的不同启动 URI／action 优先于保存的地址。该失败保存在 `process-route-failure/`；设备用例改为从水印坊实际按钮进入编辑器，不能靠预先冷启动到编辑器绕过问题。

App 根组件监听导航 `ready` 和回到前台，只在 `isReady()` 为真时领取。解析器保留路径、编码参数和片段，拒绝外部协议、账号密码、端口、协议相对路径、反斜杠和控制字符；仍通过原有路由及账号权限检查打开页面。

构建门禁同时确认原生模块、生命周期 Package 自动链接、MainActivity 为 `singleTask`，并确认 iOS 不链接本 Android 模块。实现约定见[模块说明](../../apps/mobile/modules/lumio-app-links/README.md)。

## 验证

| 检查 | 当前结果与范围 |
| --- | --- |
| App 单元 | 10 个文件、144 项通过；新增 18 项链接解析、导航就绪和消费检查 |
| Kotlin／Robolectric | 25 项通过：Core 7、Picker 4、新链接模块 10、系统路由状态 4；包含重建前后、相同 URL、普通前台链接、新任务、进程重启和迟到请求 |
| 类型／lint | App 均通过 |
| 双端配置与打包 | `test:mobile-native` 通过：8 项 Python 驱动检查、DOM 协议、2 项 CNG 插件检查、自动链接／权限及 iOS／Android Hermes 与本地 DOM 资源 |
| Android 完整功能 | 最终完整命令通过：19 个界面检查及 PNG 字节／像素核对，含 3 项导航、从 UI 进入编辑器后两次进程回收、取消换图、两份本地导出和 Worker 成品、未开放支付及第二账号隔离。API 36 ARM64 专用模拟器，Node 22.23.2；不等同实体手机或商店签名包 |
| H5 功能 | 两条真实 API／PostgreSQL／MinIO／Worker 旅程通过：私有流程上传、跨设备重开、版本冲突、账号隔离，以及绘制、换图回放和实际成品下载 |

诊断中两处测试误判已修正：未设置的 `always_finish_activities` 值为 `null`，应视为关闭，切换后只轮询读取而不重复点击；水印坊本来就包含“我的云端出图”入口，普通恢复应确认水印坊标识并排除出图页独有的“刷新出图记录”。失败现场保留在 `baseline-setting/` 和 `ready-device/`，不把失败运行记为完整通过。

最终设备完成时间为 `2026-09-12T00:26:25.091Z`。APK SHA-256 为 `07e618fb744b95884b73de79c4fc1eb8134729ad0bf74bb1312c39adcda158f2`，使用 debug APK 与当前源码的 Metro。两份编辑器导出通过像素检查；换图模糊使用新图片颜色，画笔像素存在；相册 PNG 与 Worker 私有成品原字节一致。两个测试账号的订单、流水及钻石均为零。

本包证据位于 `out/verification/android-link-recovery/`：`full-native.log`、`final-native/result.json`、4 份 Kotlin XML、`h5.xml`／`h5.log`、App 检查日志及双端打包结果。`tested-sources.json` 保存 30 个实现、配置和测试文件的摘要，最终验收后再次核对一致。原设备报告同时保存在 `out/verification/android-native/journey/`。账号申请文档和 `output/` 私人材料不属于本包。iOS 安装、实体手机、商店签名、真实支付和完整业务链路仍需后续验收。

## 交付

本包在功能分支提交和推送，不触发生产部署。同 SHA 的 GitHub Actions 结果保存到本地 `out/verification/android-link-recovery/delivery.json`，并在交付回复中提供链接。远端未启动或失败不能记为通过。收尾停止本任务的测试服务、独立数据库和专用模拟器，保留用户原有进程与数据。
