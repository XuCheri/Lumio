# Android 选图回收恢复

2026-09-12，分支 `codex/android-picker-recovery`，基于 `da04032996756dfa0efdae4ce1ea0753f9cf8fd5`。最终补丁已通过本地完整验收；不代表 T12 全部完成，未部署到生产。

## 用户可见行为

Android 在用户选图期间销毁页面或回收后台进程后，可以回到原流程继续编辑。选择新图时恢复对应用途；取消换图时保留原图、文字、Logo、图层和撤销／重做状态。恢复不会自动上传或出图，也不会把上一账号的选择交给新账号。

- 选图前保存账号、完整流程地址、用途和编辑快照；保存失败则不打开系统选择器。正常回调与恢复结果共用处理路径，页面按账号及地址领取一次。
- 快照存放应用私有文件，AsyncStorage 只保存文件指针。完整写入后再切换指针，中断保留旧快照；按实际 UTF-8 字节限制为 24 MiB，避免挤占 Android 默认 6 MiB 的共享 AsyncStorage 数据库。启动清理未提交文件，跨账号及过期记录拒绝恢复。
- 先记录系统授予的文件，再归一化图片。同一图片处理共用任务；系统选图锁跨账号保留，前台恢复不提前解锁，迟到结果不能覆盖新选择。
- 套用页恢复底图、文字和 Logo；编辑器恢复文档、参考图、历史、素材映射及草稿修订信息。其他页面提供返回原流程或放弃入口。

## 原生根因与修复

固定版本 Core `56.0.17`、ImagePicker `56.0.19`；使用 pnpm 补丁，未替换为未验证的新 SDK。

1. 原 Activity 销毁时注销了仍存活 AppContext 的回调。现在保留请求和回调，重建后重新绑定生命周期，同一 ModuleHolder 只注册一次；观察者使用当前生命周期所有者，避免持有已销毁 Activity。
2. 原实现仅在 `onHostDestroy` 持久化，且新进程异步恢复。现在启动系统页面前同步保存，在接收结果或模块注册前同步恢复映射；完成投递后更新持久状态，拒绝没有未完成请求的重复结果。
3. 原全局请求序号依赖模块注册顺序。实际新进程曾将 `ImageLibraryContractOptions` 投递给相册删除模块并崩溃。现在用模块名、处理类型和模块内注册位置绑定，新增逆序注册回归。
4. ImagePicker 原 fallback 只保存成功结果。现在保留成功、取消和错误，通过原子读取交付一次，新的选择清理旧结果。Android 显式 `buildFromSource: ["expo-image-picker"]`，防止预编译 AAR 忽略补丁；直接声明 SDK 对应 Core 依赖以稳定自动链接路径。

Expo 的 Android 回收说明见[SDK 56 文档](https://docs.expo.dev/versions/v56.0.0/sdk/imagepicker/#imagepickergetpendingresultasync)。实现同时核对安装版本的原生源码。

## 本地验证

| 检查 | 结果与范围 |
| --- | --- |
| App 单元测试 | 9 个文件、126 项通过；含 26 项选图协调／上下文检查及 5 项真实临时文件提交检查 |
| 文件提交 | 覆盖 7 MiB 快照、写入中断、指针失败、孤立文件及实际字节限制；Node 文件测试不代替 Android 设备检查 |
| Kotlin／Robolectric | 最终补丁 Core 7 项、Picker 4 项通过。API 28，直接运行安装的实现；Picker 测试替代 OS 边界，不等同设备执行 |
| App 类型／lint | 通过 |
| frozen lockfile | 通过；Core 摘要 `c912f9473e41564454efe64eeb889109c10ca910db92027a7410326e8a02492a`，Picker 摘要 `045253d900b803e6331b867a57818a1b251d40907f9a43b6cc2552199a231471` |
| 双端构建 | `test:mobile-native` 通过；含 6 项 Python 驱动检查、DOM 协议、权限／自动链接及 iOS／Android Hermes 与本地 DOM 打包 |
| API 单元 | 98 项通过；33 个集成入口在单元任务跳过，另由下一行实际执行 |
| PostgreSQL／HTTP／MinIO／Worker | 27 个文件，运行器报告 201 项通过、无跳过；使用独立 UTC PostgreSQL 16.14 和真实本地 MinIO |
| H5 功能 | 两条云端草稿、绘制与换图回放核心旅程通过，包含真实上传、跨设备重开、冲突、账号隔离和 PNG 下载；本轮未声称完整 H5 套件全部重跑 |
| Android API 36 ARM64 | 最终补丁在 Node 22.23.2 下，16 个界面检查及 PNG 字节／像素检查通过。debug APK＋当前 checkout 的 Metro，不是商店签名包或实体手机 |

完整 Android 入口包含 APK 构建、11 项原生测试和实际界面旅程：真实登录、取消选图、Activity 销毁恢复、大图归一化、Worker 出图、相册、分享、冷启动历史；编辑器选图时回收整个后台进程并核对实际底图；绘制两步后再次回收进程并取消换图，核对原图和笔画；保存云端、冷启动换图回放，再核对两个本地导出和 Worker 成品的实际像素。最后验证未开放支付不产生订单／账本／钻石，第二账号不能读取第一账号的历史和私有草稿。

证据目录 `out/verification/android-picker-recovery/`：

- `portable-postgres.xml`／`.log`、`portable-api-unit.log`、`portable-mobile-e2e.xml`、`portable-h5.log`。
- `kotlin-tests.xml`、`picker-kotlin-tests.xml`；均加入 CI 证据上传。
- `scoped-first-pass/result.json`：第一轮完整通过，APK SHA-256 为 `d94bf7c27ea3b86ee17bd4cf231d1b67769b341e94fe536f839d6092129e4283`。
- 最终设备证据 `out/verification/android-native/journey/result.json`：2026-09-11T23:29:21.871Z 完成；APK SHA-256 为 `394dae0e8b4b67553739a6a8cfeebb2291b3954fbe158750d6ffd584474040b4`。16 个界面检查、两个编辑器导出、换图模糊／画笔像素、相册与 Worker 原字节一致，两个账号的订单／账本／钻石均为零。
- `final-node22-native.log` 记录最终完整命令通过；`node24-final-build-checks.log` 保留先前运行时异常及之前通过的依赖／App／双端检查；`source-manifest.json` 保存本地验收的源文件摘要。

## 验证中纠正的假阳性

仅写 `always_finish_activities=1` 不会实际启用 Android 的销毁行为。现在操作开发者选项，并要求事件日志出现 MainActivity 的 `wm_on_destroy_called`；进程场景使用 `am kill` 且确认旧进程已消失，再回到原系统选择器。

UIAutomator 会在最近任务转场未结束时读到选择器，此时点击可能丢失。现在等待 InputDispatcher 的实际照片窗口焦点和转场输入层隐藏，然后单次点击；不重试提交动作。3 项新增驱动回归覆盖该判断。

早期“导出按钮存在”的判断曾误报恢复成功，随后“请先选择目标图”和 waiting 快照推翻了它。现改为核对实际底图、尺寸及最终 PNG 像素。该失败保存在 `process-no-source/`；模块错投崩溃见 `process-persist-crash.log`。失败时单独保存 crash buffer，避免普通 logcat 尾部覆盖关键异常。

## 独立测试服务与剩余边界

最终补丁的第一次功能复验在准备环境时被 Node 24.15.0 内部 `setTypeOfService EINVAL` 异常中断，还未进入设备检查。已保存失败日志并核对测试子进程退出，改用项目忽略目录中的官方 Node 22.23.2（安装归档与官方 SHA-256 一致），与 `.nvmrc`／CI／生产主版本对齐；不修改系统默认 Node。上游有[同类 macOS 网络异常记录](https://github.com/nodejs/undici/issues/5544)，本轮没有屏蔽异常或把失败运行记作通过。

Docker 曾因磁盘满退出，新增 `LUMIO_TEST_MINIO_BIN` 显式选择独立本地 MinIO；每次使用私有临时目录、随机回环端口、合成凭证和自身子进程，退出只清理自身资源。新增真实双实例检查，验证 S3 字节读写、数据／凭证隔离、重复清理及另一实例继续工作。默认 CI 仍使用固定 Docker 镜像。

本轮本地 MinIO 为 `RELEASE.2025-10-15T17-29-55Z`，与 CI Linux 镜像版本不同。本地 PostgreSQL 使用 UTC；首次继承 macOS `Asia/Shanghai` 时重试时间测试失败，因为 Prisma 无时区 DateTime 与 SQL `NOW()` 的会话时区不同。新建专用 UTC 库后完整复验通过；没有修改用户数据库。生产时区核对仍属于部署验收，不能以测试库设置代替数据审计。

- 同一 ReactHost 中 Activity 销毁后通过新深链重建时，Expo Router 56.2.11 优先恢复旧导航状态，仍需单独修复。绘制场景先冷启动进入编辑器，再实际触发选图回收；不把这个准备步骤计作深链缺陷已修复。
- `test:deploy` 最近仍为 29 通过、3 项 Docker 相关失败；本地 MinIO 功能通过不等于容器或生产部署通过。
- iOS 安装、实体手机、商店签名、真实支付和完整原生创作工具继续验收；不以本工作包代替流程交易或扭蛋打码交付。
- 测试入口已清理自身 API、MinIO、Worker、Metro 和合成业务数据；交付收尾另关闭专用模拟器、ADB 和独立 PostgreSQL，保留用户原有进程、Docker 数据、账号材料及数据库。

## 提交与远端

本包在功能分支提交和推送，不触发生产部署。推送后的同 SHA Actions 结果保存在本地 `out/verification/android-picker-recovery/delivery.json`，并随交付回复提供链接；远端未实际执行的任务不算通过。
