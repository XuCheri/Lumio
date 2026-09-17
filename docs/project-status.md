# 开发现状与差距

核对日期：2026-09-18。本轮补充 T06b2b 作者私有固定商品版本试运行及 T12h 收藏／浏览账号云同步；T12g、官网及 03:36（Asia/Shanghai）的 API／Admin 升级保留各自验证记录。当前开发已接入奖池正式发布、停售／重开、不可变版本和公开预览，见[发布验证](verification/2026-09-10-pool-publishing.md)；水印私有云端草稿、素材归属及跨设备编辑／套用见[草稿验证](verification/2026-09-10-watermark-cloud-drafts.md)。T06b1 固定版本提审、后台内容审核与作者查询已通过完整本地回归，见[审核验证](verification/2026-09-10-watermark-review.md)。T08a 本人草稿的云端出图、私有 PNG 和任务管理已完成本地验证，见[出图验证](verification/2026-09-10-watermark-render-jobs.md)。T04a 可重放绘制及最终原生、浏览器与容器回归已通过，见[绘制验证](verification/2026-09-10-replayable-paint.md)。T07a Apple 服务端签名与购买绑定已通过本地回归，见[核验记录](verification/2026-09-12-apple-iap.md)。T07b StoreKit 客户端与未完成交易恢复已接入，验证及发布边界见[客户端记录](verification/2026-09-12-apple-purchase-client.md)。T07c 安卓支付宝官方 SDK、幂等下单、通知／查单验签和恢复已接入，见[本包记录](verification/2026-09-12-alipay-app-pay.md)。

T12h（9/18）已接入收藏和浏览记录的账号云同步、分页、下架移除、失败恢复与迟到响应隔离，注销同步清理个人记录；旧的无归属本机数据不自动导入。接口与功能回归见[收藏／浏览验证](verification/2026-09-18-pool-collections.md)。本包尚未部署，也未完成原生设备专项验收。

T06b2a（9/18）已接入后台商品建档、资料编辑、归档恢复和不可变版本历史；接口回归及后台 21 条浏览器旅程均已通过，见[商品版本验证](verification/2026-09-18-watermark-products.md)。公开上架、定价、订单与购买授权仍待完成。

T06b2b（9/18）已实现作者本人商品／版本分页查询、固定版本试运行、替换底图／LOGO／文字／颜色、真实 Worker 出图及私有成品查看下载，App 与后台任务显示固定商品版本来源。完整本地 API 34 文件、288 个 runner 检查及 25 份迁移，后台 21 条、H5 42 条旅程均通过；双平台 Hermes 与 Android APK 构建通过，Android 模拟器完整 32 个界面检查点及相册 PNG 字节／像素核对通过。见[本包验证](verification/2026-09-18-watermark-product-trials.md)。本包尚未部署；公开定价、买家购买授权及 D05 规则仍待完成。

T06b1 交付时仅确认服务器 API 和数据库正常；9/18 03:36 API／Admin 已升级至 `e684ec5`，H5 仍是较早的奖池筹备版本 `0d950e1`。服务端部署与完整业务验收分别记录，见[服务器升级记录](verification/2026-09-18-server-upgrade.md)。尚未完成的核心链路是水印商品购买与授权、真实支付和抽取后打码下载；T08a 本人草稿服务端出图已接入，商业授权与生产验收仍待完成；云端 OSS、短信、公网 HTTPS 与 iOS／Android 真机也仍待验收。10 月 1 日首发条件和风险见[上线倒排计划](release-2026-10-01.md)。

T12e 已补齐本机 Android 工具链，实际构建并安装 debug APK，在 Android 16 ARM64 模拟器通过登录、选图、真实上传出图、私有预览、相册保存、分享取消、冷启动和账号隔离共 8 个检查点；实际相册 PNG 与 Worker 成品逐字节一致。发现并修复了此前逻辑 mock／Hermes 检查未暴露的启动、上传和下载兼容问题，见[Android 验证](verification/2026-09-10-android-native.md)。iOS 安装、实体手机、商店签名及完整原生编辑器仍待验收。

9/14：Android 替换项专项 4 项、完整旅程 23 项及 148 项 App 单元测试已通过，修复 React 初始化前选图结果丢失，见[原生恢复记录](verification/2026-09-14-android-flow-inputs.md)。阿里云验证码 SDK、通道配置、并发签发和迟到结果隔离已接入，见[短信说明](aliyun-sms.md)及[验证记录](verification/2026-09-14-aliyun-sms.md)。上述为当时的本地结果；9/18 API 已部署至 `e684ec5`，短信签名／模板和真实收信仍待验收。

## 1. 状态判定

9/14 首页广告图片：独立上传、私有预览、保存后发布及受控公开读取已接入；完整接口回归 232 项、后台及 H5 各 3 条旅程通过，见[验证记录](verification/2026-09-14-home-ad-images.md)。提交 `b4438b0` 已推送；对应 CI 因 GitHub 账户账单／消费上限问题未启动，当时未部署；9/18 API／Admin 已包含该实现，正式对象存储、H5 更新及线上图片业务仍待验收。

9/18 个人资料 T12g：头像暂存上传、私有预览、保存／清除及签名云同步已实现；旧本机签名仍仅显式导入后才同步。本轮修复选图处理中状态挂起，以及同账号资料保存响应逆序返回时旧结果覆盖新资料。共享单元 95 项、App 单元 166 项、真实 PostgreSQL／HTTP／MinIO 30 文件 251 个 runner 条目（228 个 testcase＋23 个父级）、H5 5 文件 25 条均通过，全工作区类型与 lint 通过。H5 与原生受测源码哈希无变化；重新构建 Android debug APK 后，完整 28 个 UI 检查点、实际 PNG／WebP 与数据库收尾均通过。测试自建服务、模拟器、临时数据和端口已清理。功能提交 `1de7524` 已推送；[CI 35264021667](https://github.com/XuCheri/Lumio/actions/runs/35264021667) 的 6 个 job 均因账户账单／消费上限问题未启动。记录见[账号资料验证](verification/2026-09-14-account-profile.md)，本轮接口回归证据位于 `out/verification/account-profile-media-2026-09-18/`。9/18 03:36 头像／签名后端已随 `e684ec5` 部署，正式对象存储尚未配置，H5 前端仍未更新，线上实际图片业务未验收。本机通过不代表完整生产链路、iOS 或实体手机已验收。

9/18 官网与服务器：官网改版提交 `09f97cb` 已推送并部署；[官网](http://47.107.141.106:3081/) 当天重新检查返回 HTTP 200，首页内容哈希一致。03:08（Asia/Shanghai）只读盘点时，H5 与 Admin 均标记 `0d950e1`，API 健康但提交号未知，未见 Docker Worker。03:36 API／Admin 已升级至 `e684ec5d2d567c32881f34a503971b778feddfe9`，API 镜像 `19122dcdf61d`、Admin 镜像 `d17132cfb72c`；备份恢复演练和正式迁移通过，成功迁移共 22 条，39 张既有表原列数据哈希不变，原 PostgreSQL／Redis 容器与部署环境文件保留，公开 `/api/health` 返回 HTTP 200。H5 尚未发布，仍为 `0d950e1`；Worker 镜像已在目标服务器构建，7 条真实沙箱渲染测试通过；因 S3 和 Worker token 未配置，尚未启用生产出图。见[服务器升级记录](verification/2026-09-18-server-upgrade.md)。

9/12 替换项配置：已补齐创作者固定署名／图片、可替换文字／LOGO、名称与必填开关；保存及重开保留选择，套用表单、HTTP 与 Worker 拒绝缺失必填内容。三条真实 H5 旅程及替换 LOGO 的实际 PNG 校验通过；详见[本包记录](verification/2026-09-12-watermark-flow-inputs.md)。本包仍不建立商品购买授权，也不表示原生设备或生产已验收。

9/12 最新 Android 验收：选图期间的页面／进程回收、重建时的新链接、重复相同链接、普通返回及 App 内导航后的编辑器恢复已接通。最新本地结果为 144 项 App、25 项原生、两条 H5、双端打包，以及 19 个 Android 界面检查和实际 PNG 核对。范围与证据见[页面恢复验证](verification/2026-09-12-android-activity-links.md)；这补充上方历史 T12e 结果，不代表 iOS 安装、实体手机、支付或生产部署完成。

平台已能维护商家、画师、多对多合作、作品有序署名和奖池商家归属，App 目录及画师／商家入口已接入新关系，抽取及权益保留来源快照。订单原子履约、交易去重与钱包／会员并发修复继续保留。作品建档及私有母版版本已接入，正式发布本轮接通，云存储配置和交易交付仍需继续闭环；所有工作包的测试与发布证据分别记录，不能用某次绿色流水线证明整个一期完成。

- **服务端已实现**：有真实 API／数据库逻辑；不自动表示已上线验收。
- **部分实现**：已有基础模块，关键业务步骤或安全一致性仍未闭环。
- **本地实现／模拟**：可交互但不能作为跨账号、跨设备的正式业务依据。
- **待建设**：缺少相应生产模块。表或枚举预留不算业务完成。

## 2. 一期能力盘点

| 能力           | 当前证据                                                                                                                                        | 状态与缺口                                                                                                                                                                                                              | 对应任务                     |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| 手机账号       | [auth](../services/api/src/auth/auth.service.ts)、[App 会话](mobile-session-lifecycle.md)                                                       | 服务端已实现；App 已增加启动身份确认、会话隔离、明确失效／断网恢复及自动化，正式模式关闭模拟第三方入口；注册／恢复事务与验证码页面保护已接入，生产短信、原生及跨标签页仍待验收                                          | T02、T12a–c                  |
| 奖池目录与筹备 | [catalog](../services/api/src/catalog/catalog.service.ts)、[奖池发布](pool-publishing.md)                                                       | 正式发布／停售、换版、真实题材和公开带水印预览本轮已接通；可由后台创建正式版本，本地后台及 H5 回归通过，部署状态见本包交付记录                                                                                          | T03、T05                     |
| 商家／画师     | [独立资料服务](../services/api/src/admin/supply.service.ts)、[署名服务](../services/api/src/admin/attribution.service.ts)                       | 独立资料、合作、作品多署名、奖池商家归属及 App 展示已接入；旧 Creator 仅保留兼容，实际存量映射、合同授权及旧字段退场待完成                                                                                              | T03a／T03b／T03c             |
| 作品建档       | [建档服务](../services/api/src/admin/artwork.service.ts)、[后台页面](../apps/admin/src/components/Artworks.tsx)                                 | 图片草稿建档、查询、编辑与归档，含并发／审计和引用保护；历史作品只读；私有母版上传及版本／预览已接入，发布版本固化母版引用，云端存储仍待验收                                                                            | T05a／T05b                   |
| 扭蛋引擎       | [gacha](../services/api/src/gacha/gacha.service.ts)：事务、行锁、保底、库存、权益、幂等回执                                                     | 发布换版与抽取并发已通过真实数据库／HTTP 回归；管理发布本轮接入，实际运营规则仍需定稿                                                                                                                                   | T01、T05                     |
| 钱包／流水     | [wallet](../services/api/src/wallet/wallet.service.ts)                                                                                          | 读取与 owner 后台用户／订单／流水核账入口已实现；Apple 与支付宝本地接入已完成，真实渠道验收、退款和余额调整未闭环                                                                                                       | T07                          |
| 个人作品资产   | [assets](../services/api/src/assets/assets.service.ts)：Owned、Entitlement                                                                      | 服务端列表已实现；未打通资产→打码→下载                                                                                                                                                                                  | T09                          |
| 文件交付       | [storage](../services/api/src/storage/storage.service.ts)：按有效权益签名专属成品                                                               | T09a 已移除母版／任意文件回退，校验期限、次数、类型和成品绑定；私有母版入口已实现，打码产物管线与云端交付仍待完成                                                                                                       | T05、T09                     |
| 会员           | [membership](../services/api/src/membership/membership.service.ts)：有效期及每日配额                                                            | 服务端只读和开通辅助逻辑已实现；支付、运营定价、水印额度待补                                                                                                                                                            | T07、T10                     |
| 水印编辑器     | [editor](../apps/mobile/src/app/watermark/editor.tsx)、[store](../apps/mobile/src/store/watermark-editor.ts)、[绘制契约](watermark-painting.md) | 可重放画笔／橡皮／模糊、云端保存、换图重放与原生本地导出已接入；后台预览和 Worker 共用渲染。最终验证见本包记录，iOS 安装、实体设备及完整创作案例待验收                                                                  | T04a                         |
| 流程保存／套用 | [compileFlow](../packages/shared/src/watermark-engine.ts)、[apply](../apps/mobile/src/app/watermark/apply.tsx)                                  | T06a 私有草稿／素材及跨设备重开、T08a 本人草稿云端任务已接入；T12e Android 模拟器已实际完成选图→上传→出图→预览→相册／分享并核对成品。iOS、实体设备与商品购买仍待完成                                                    | T04、T06、T08、T12e          |
| 流程商品与购买 | [commerce 契约](../packages/shared/src/commerce-contract.ts)仅有 topup、membership                                                              | T06b1 已实现提审／撤回与审核；T06b2a 商品档案与不可变版本、T06b2b 作者私有固定版本试运行已接入，本地接口、后台与 H5 通过；本包尚未部署，公开上架、定价、订单、买家授权及 D05 仍待完成                                                                                                                  | T06、T07                     |
| 图像 Worker    | [出图任务](watermark-render-jobs.md)及独立进程                                                                                                  | T08a 本人草稿出图、持久状态、重试／取消及私有成品已接入；本地接口／H5／Linux ARM64 镜像通过；9/18 目标服务器镜像与 7 条沙箱渲染测试通过；生产存储与 Worker 尚未启用，购买授权、扭蛋及完整出图链路待完成                                                                                           | T08                          |
| 版权溯源       | 权益生成 traceId，Prisma 预留 WatermarkTrace                                                                                                    | 没有图内盲水印嵌入／提取管线；不能把随机 ID 等同于隐形水印                                                                                                                                                              | T09（具体范围依 D04）        |
| 首页运营       | [广告服务](../services/api/src/home-ads/home-ads.service.ts)、[维护说明](home-advertisements.md)                                                | 四个广告位、草稿／发布／下架、排序排期、有效目标选择和 App 真实展示已接入；独立图片上传本地已验证，API／Admin 于 9/18 部署至 `e684ec5`；正式存储、H5 更新及线上图片／原生验收待完成，其他榜单与推荐仍需收敛                                                               | T11、T12                     |
| 管理后台       | [AdminShell](../apps/admin/src/components/AdminShell.tsx)、[登录](../apps/admin/src/app/login/page.tsx)                                         | 独立账号／会话／审计、真实登录与退出、owner/viewer、真实看板、商家／画师及双向合作面板已通过回归；已有 standalone 容器与发布门禁，9/18 已部署至 `e684ec5`，见[服务器升级记录](verification/2026-09-18-server-upgrade.md)；已增加 owner 用户、订单、余额流水和权益查询；其余业务菜单待建 | T02、T03、T05、T06、T07、T11 |
| 收藏／浏览     | [collections](../apps/mobile/src/store/collections.ts)                                                                                          | 账号级服务端持久化与 App 分页／重试已接入，旧全局本机数据不自动读取；见[验证记录](verification/2026-09-18-pool-collections.md)，本包尚未部署                                                                                                                                                                                          | T12                          |
| 社区／秀图     | [community](../apps/mobile/src/store/community.ts)、[showcase](../apps/mobile/src/store/showcase.ts)                                            | 模拟内存状态；不进入当前一期核心验收                                                                                                                                                                                    | D09                          |
| 情侣／闺蜜绑定 | [bond](../services/api/src/bond/bond.service.ts)                                                                                                | 服务端已有邀请、接受、解除；首发入口及并发规则仍需确定                                                                                                                                                                  | D09                          |

## 3. 需要优先处理的技术问题

| 编号 | 已观察到的问题及影响                                                                                                                                                                                                                                                                                                        | 处理归属                                  |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| R01  | 商家与画师的独立模型、合作、署名和目录已接入；真实存量补录、合同授权和旧 Creator 字段退场尚未完成；母版供稿与发布接 T05                                                                                                                                                                                                     | T03 后续／T05                             |
| R02  | 本轮已修复：订单、支付交易、钱包账本、会员及赠钻同事务提交；失败回滚，重试与并发不重复发放。历史完成态订单不自动补发，需核账                                                                                                                                                                                                | T07 履约基础已验证                        |
| R03  | 已有渠道＋externalId 唯一约束；T07a 新增官方 Apple 签名／证书链验证、明确应用及环境、订单专属购买 UUID、购买状态与时间核对，履约前重读绑定；签名、跨订单复用与并发已有真实密码学／数据库验证。StoreKit 调用和恢复已在 T07b 接入；iOS 原生、真实沙盒、通知及退款尚未闭环，见[本包记录](verification/2026-09-12-apple-iap.md) | T07a 服务端核验已接入，真实渠道验收未完成 |
| R04  | T07b 已接入 iOS StoreKit；T07c 已接 Android 支付宝 SDK、幂等下单、原始响应验签、通知／查单／关单及跨重装恢复。微信实际渠道仍待接入，网页不开放购买；三方真实沙盒／正式付款、退款及生产验收未闭环                                                                                                                            | T07b／T07c 本地接入已验证，真实渠道未验收 |
| R05  | [签名下载](../services/api/src/storage/storage.service.ts)已限制为有效权益的专属成品；旧文件未自动绑定，缺成品时拒绝下载。尚缺可信打码生成、产物确认与实际文件验收，不能声称已完成强制打码交付                                                                                                                              | T08、T09 后续                             |
| R06  | [生产 Compose](../infra/docker/docker-compose.prod.yml)已显式映射支付／S3／后台变量，配置传递回归通过；实际凭证及云端业务联调仍待验收                                                                                                                                                                                       | T13                                       |
| R07  | [Dockerfile](../services/api/Dockerfile)已改为迁移失败拒绝启动，增加上下文白名单；重试、停止信号及真实 Docker 上下文回归已通过                                                                                                                                                                                              | T13                                       |
| R08  | T06a 已将真实账号私有草稿和素材接入服务端，限制素材归属并保留保存版本；T08a 已接本人草稿 Worker 出图，商品发布／购买授权仍待建设                                                                                                                                                                                            | T04、T06、T08                             |
| R09  | [CI](../.github/workflows/ci.yml)已包含 PostgreSQL、后台浏览器和部署保护；API／H5 部署依赖同一 SHA 的完整 CI。H5 完整旅程和 Android 水印功能自动化已接入，iOS 设备及其余业务功能仍需继续覆盖，远端执行状态见本轮验证记录                                                                                                    | T01、T02、T13                             |
| R10  | [题材分类](../apps/mobile/src/lib/pool-meta.ts)已使用后台真实题材；真实奖池详情关闭模拟中奖播报与福利区；其余页面仍有静态榜单、活动和运营占位，不能直接当正式内容上线                                                                                                                                                       | T05、T11、T12                             |
| R11  | 已新增 admin 容器、同提交 CI、版本／资源／代理验收及生产镜像浏览器测试；公网 HTTPS 仍待备案及证书，当前访问方式见后台部署记录                                                                                                                                                                                               | T13 后台部署                              |

`commerce/status.ready` 是配置就绪信号，不代表渠道或交易已经验收。支付宝现已检查应用／收款编号、RSA 密钥结构、环境和通知 URL；其他渠道的检查程度各异。均不能用这个状态替代真实支付、回调及到账测试。

## 4. 当前自动化验证基线

T07c（2026-09-12）：Android 支付宝客户端与服务端已接入。完整 PostgreSQL／HTTP 200 项、App 单元 94 项通过；网关可选付款时间修复后，最终 Node 22 API 镜像内的 15 项支付检查另行通过。Android 完整 13 个检查点、H5 购买与绘制 2 条旅程、后台生产镜像 1 条旅程、Worker 镜像 6 项 PNG 检查，以及类型／lint／冻结安装／双平台 Hermes／32 项部署保护通过。原生回归修复了未开放支付提示丢失和 Expo DOM 首次属性发送时序问题；模拟器改为 3 GiB 后完成完整验证。真实支付宝收银台、实体设备、生产付款和部署尚未验收，见[支付宝验证记录](verification/2026-09-12-alipay-app-pay.md)。

T07a（2026-09-12）：Apple 订单购买绑定及官方验签已接入；完整 PostgreSQL／HTTP **25 文件、189 项检查，零跳过**，后台 **15 条**、H5 **28 条**、部署保护 **32 项**通过；API 单元 **93 项**、共享 **79 项**、移动端 **48 项**和全工作区类型／lint、OpenAPI、冻结安装通过。原 Dockerfile 的新 Node 22 API 镜像构建成功，镜像内非 root／只读的签名测试 **9 项**、真实 HTTP／数据库及支付迁移 **8 项**通过。真实 Apple 沙盒、StoreKit、通知和退款未验收，本包未部署，详情见[Apple 核验记录](verification/2026-09-12-apple-iap.md)。

T04a（2026-09-12）：最终 Android 完整 **12 个功能检查点**、H5 **28 条**、后台 **15 条**、PostgreSQL／HTTP／MinIO／Worker **24 个文件、183 项 runner 检查（含父级）**通过；共享单元 79、移动端单元 48、API 单元 84、Worker 像素 6、部署保护 32 项通过。最终移动端类型／lint、双平台 Hermes 和本地 DOM 构建通过，新 Worker 镜像在非 root／只读／无网络容器中通过 6 项实际 PNG 测试。真实笔画、取消重开、云端保存、换图重放和相册成品已验证，详见[绘制验证](verification/2026-09-10-replayable-paint.md)。没有执行 iOS 设备、实体手机或商店签名包验收；本包未部署。

T12e：Android 实际 debug APK 与专用模拟器 **8 个功能检查点及相册 PNG 字节／像素核对通过**；完整 H5 **27 条**、移动端单元 **45 项**、部署保护 **32 项**、全工作区类型／lint、双平台 CNG／Hermes 构建与冻结安装通过。各测试环境见[本包验证](verification/2026-09-10-android-native.md)。不代表 iOS、实体设备、商店包或支付验收。此前推送的 `295a8cb` CI 经本轮复核仍因 GitHub 账单／支出限额未开始执行。

T12d：移动端单元 43 项通过（新增原生文件边界 15 项，系统模块为 mock），类型／lint、部署保护 32 项及双平台 CNG／Hermes 构建通过。H5 完整执行 26 条通过，预览定位修正后完整水印旅程定向复验 1 条通过；实际成品解码、下载及截图已核对，见[本包验证](verification/2026-09-10-native-watermark-files.md)。原生系统权限、相册、分享和 Activity 回收尚未经过设备验收。

T08a 出图包：PostgreSQL／HTTP／MinIO 与独立 Worker **24 文件、182 项检查**（包含父级计数），H5 完整 **27 条**、后台完整 **15 条**通过；截图检查发现的后台裁切已修复，位置断言和最终完整 15 条回归通过。19 份迁移、旧库保留、类型检查、OpenAPI 和单元回归通过；共享契约 75、API 单元 84、App 单元 28、Worker 3、部署保护 32 项。本地 Linux ARM64 / Node 22 在非 root、只读、无网络容器中的真实渲染 3 项通过，不代表目标服务器、原生或支付已验收。详情见[出图验证](verification/2026-09-10-watermark-render-jobs.md)。

T06b1 前一工作包完整本地回归：PostgreSQL／HTTP／MinIO **23 文件、169 项 runner 检查**（包含父级计数），后台 **14 条**、H5 **27 条**功能旅程全部通过；18 份迁移和结构核对通过。API 单元 84 项、共享契约 73 项、移动端单元 28 项、部署保护 31 项通过。默认单元入口中的数据库跳过项在专用集成入口实际执行；首次后台测试库残留导致的失败与复验详情见[审核验证](verification/2026-09-10-watermark-review.md)。这不是原生或真实支付验收。

各工作包有独立执行证据，历史数字不代表当前完整测试集。上一已部署 T09a 基线为 PostgreSQL／HTTP 79 项、14 文件、11 份迁移，后台 7 条旅程、H5 4 条旅程和部署保护 29 项，见[下载权限记录](verification/2026-09-09-download-guard.md)。

T05b 新增真实 MinIO 上传／私有读取／故障恢复与后台选图流程，第 12 份迁移保持历史文件未绑定；本包实际测试数量与结果统一维护在[母版上传记录](verification/2026-09-09-artwork-upload.md)。API 默认单元入口不连接数据库，集成入口必须提供专用测试库并拒绝空跑或跳过。浏览器使用真实 API 与 Next 生产构建，验证实际图片解码；不能代替原生 App、真实支付、OSS 或完整水印交付验收。

测试入口：[test-postgres.ts](../services/api/src/scripts/test-postgres.ts)、[Playwright 配置](../playwright.config.ts)。JUnit 分别在 services/api/test-results/postgres.xml 和 test-results/admin-e2e.xml；图片上传截图在 test-results/admin-artwork-media.png。测试使用临时合成账号、作品及私有存储，结束清理本次夹具和进程，不操作原有数据库服务。

本机 Node 为 24.15.0，仓库及 CI 使用 Node 22。CI 冻结依赖、构建实际 API／Admin 镜像，并在独立 Compose 内执行生产 Cookie、版本、资源、登录、写入及退出测试。具体部署状态须看同一 SHA 的执行记录，不能以服务器健康代替业务验收。

## 5. 工作区与文档治理结果

此前处理的原有 5 个文件分别负责个人中心入口、资料编辑页、App API 接缝、会话 store、账号服务测试。该轮修复了 H5 错误不可见、游客深链、模拟用户资料重置和签名刷新丢失，新增按账号保存的本地签名草稿。当时只接通昵称接口；头像与签名的后续实现和验收以 [T12g 账号资料记录](verification/2026-09-14-account-profile.md)为准。功能提交已推送，9/18 API／Admin 部署见[服务器升级记录](verification/2026-09-18-server-upgrade.md)；H5 尚未更新，CI 阻断与线上业务验收分别记录。

前轮已整理需求、现状、架构、任务、测试和验收文档，并将旧计划保存至[历史快照](archive/2026-09-07/README.md)。随后完成 T01 回归地基、T02 后台基础和 T13 部署前置保护；原有资料编辑在本轮经用户授权纳入。已更新公司主体／阿里云／中国大陆双端的申请清单、两人倒排计划及任务状态，历史快照继续保留。

T07b（2026-09-12）：App 已接 StoreKit 商品、购买和未完成交易恢复，真实模式不再开发赠钻；恢复接口执行当前账号绑定核验与原子到账。本包数据库／HTTP 190 项、App 单元 80 项、双平台 Hermes、Android 完整 13 个检查点及镜像内 Node 22 的 7 项 Apple 接口检查通过。完整交付证据和最终浏览器结果见[客户端验证](verification/2026-09-12-apple-purchase-client.md)；未将 SDK 模拟调用或 Android 未开放渠道测试当成 iOS 真机／沙盒付款，真实支付与生产部署仍未完成。
