# T07b：StoreKit 购买、恢复及不可用渠道入口

基线 `3f54dc9`；分支 `codex/apple-purchase-client`。本机日志位于 `out/verification/apple-purchase-client/`。本包新增真实 SDK 调用及服务端恢复接口，但未连接真实 Apple 沙盒，也未部署。

## 已验证行为

- 真实 HTTP／PostgreSQL 恢复接口验证身份、UUID v4、交易号、严格字段与订单归属。四路并发恢复加重试只发放一次；更换订单绑定不能复用同一交易。API 内部使用 T07a 的真实验签和事务，Apple 查询用可控测试响应。
- 购买控制器与 SDK 适配器测试覆盖 StoreKit 价格／币种／类型，订单 UUID 传入、监听顺序、取消和等待批准、重复回调、恢复、结束交易失败、账号切换及鉴权世代；只有服务端已确认履约才结束交易。
- Android／网页真实模式不使用本地赠钻，不创建无法支付的订单。正式支付能力仍待后续验收。

## 验证进度

| 检查                             | 结果与证据                                                                                                                                                           |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PostgreSQL／HTTP 全集成          | 25 文件、190 项 runner 检查，零失败／零跳过；20 份迁移及模型比较通过，`integration.log`                                                                              |
| App 单元／适配器                 | 80 项通过，其中本包新增 32 项；`mobile-tests.log`、`unit-tests.log`                                                                                                  |
| API、共享、Worker 单元           | 全工作区测试通过；API 93／共享 79／Worker 6 项通过，默认跳过的 31 个数据库项不计成功；数据库由上一行完整执行                                                         |
| 类型／lint／OpenAPI／部署保护    | 全工作区类型与 lint 通过，接口快照生成及 32 项部署保护通过；日志分别保存                                                                                             |
| 冻结安装                         | `pnpm install --frozen-lockfile` 通过，`frozen-install.log`                                                                                                          |
| iOS／Android 模块、权限与 Hermes | 最终源码通过；iOS 实际模块解析、Android 排除 Billing、双平台权限及 Hermes／DOM 资源通过，`native-bundles-final.log`                                                  |
| Android debug APK／完整模拟器    | 完整入口构建 APK 并通过 13 个检查点；PNG 字节／像素核对、两账号订单／流水／余额均通过，`android-native.log` 及 `out/verification/android-native/journey/result.json` |
| 后台／H5 浏览器                  | 后台 15 条通过（1.9 分钟），`admin-browser.log`；H5 全部 29 条通过（7 分钟），`mobile-browser.log`；最终入口另行定向复验，`mobile-purchase-final.log`                                                                                  |

Android APK：ARM64 debug，88,358,966 字节，SHA-256 `1ea78b10b6f9b3b4c09c0b5baac0104d060e3d31611d2b3fdeba7363a1d717ee`。实际运行的是本次 checkout 的 Metro JavaScript。原生截图完成后，仅调整充值说明文案与弹窗底色：移除“服务端”术语及未开放平台无法操作的同步提示；底色改为不透明以避免底层文字干扰，两项均通过最终 H5 入口复验，不另行重复整个 Android 图片旅程。

## 生产运行环境验证

原 `services/api/Dockerfile` 已构建新 API 镜像 `lumio-api:iap-client-20260912`，索引摘要为 `sha256:a096ec6cee6db3b613c30011bad35da9f54b37362d9e41d614aa7aa1ba0ed384`，构建日志 `api-image.log`。镜像内 Node 22、UID 1000、只读文件系统与独立内部 Docker 网络下，在另一空白专用库应用全部 20 份迁移，再执行 Apple 真实 HTTP／数据库测试，**7 项 runner 检查（包含父级）通过、零跳过**，涵盖本包新增恢复入口。见 `node22-http.log`。这是定向 Linux 验证，未替代全仓库回归或线上部署。

## 修复与边界

原生模块验证初次误把 Expo 56 返回的模块对象当成字符串，检查失败。实际自动链接结果包含 `ExpoIapModule`；改按真实 `class` 字段断言，保留 Android 不链接 Billing 的检查。没有跳过模块检查或放宽断言。

测试中增加了不确定交易的重复扣款保护、恢复期间禁止再次发起购买、失效价格清理、同步鉴权世代检查及多笔恢复中成功交易不能掩盖失败交易。H5 截图原先截到弹窗入场动画，最终截图增加完整视口断言并禁用截图时的有限动画。

本机只有 Apple Command Line Tools，未安装完整 Xcode；没有执行 CocoaPods／IPA 编译或真实 iPhone 付款。SDK 单元测试使用模拟原生接口，Android 测试只验证渠道未开放时的行为，均不能当成 StoreKit 实付验收。真实商品、通知、退款、水印购买授权、生产渠道和部署仍未完成。

推送后按同一提交检查 GitHub Actions，并将结果留在本地交付记录；不能用前一提交的账单问题替代本次检查。
