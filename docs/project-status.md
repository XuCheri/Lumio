# 开发现状与差距

核对日期：2026-09-09。作品署名和奖池归属已随 `b95e237` 部署；后续 `831a0c8` 已通过完整 CI、API／Admin 和 H5 实际部署，后台浏览器登录核验通过。H5 动态路由代码已发布，正式 Nginx 配置仍待 root 应用，不能把独立预览视作正式生效，见[署名与路由记录](verification/2026-09-09-catalog-attribution.md)。作品建档为当前新增工作包，验收见[建档记录](verification/2026-09-09-product-drafts.md)。真实渠道、公网 HTTPS 与原生真机仍未验收。

## 1. 状态判定

平台已能维护商家、画师、多对多合作、作品有序署名和奖池商家归属，App 目录及画师／商家入口已接入新关系，抽取及权益保留来源快照。订单原子履约、交易去重与钱包／会员并发修复继续保留。作品建档新增草稿及归档管理，母版、奖池发布和交易交付仍需继续闭环；所有工作包的测试与发布证据分别记录，不能用某次绿色流水线证明整个一期完成。

- **服务端已实现**：有真实 API／数据库逻辑；不自动表示已上线验收。
- **部分实现**：已有基础模块，关键业务步骤或安全一致性仍未闭环。
- **本地实现／模拟**：可交互但不能作为跨账号、跨设备的正式业务依据。
- **待建设**：缺少相应生产模块。表或枚举预留不算业务完成。

## 2. 一期能力盘点

| 能力 | 当前证据 | 状态与缺口 | 对应任务 |
| --- | --- | --- | --- |
| 手机账号 | [auth](../services/api/src/auth/auth.service.ts)：注册、密码／OTP 登录、刷新轮换、注销、自助改密换号 | 服务端已实现；生产短信及端到端行为待验收，第三方登录仍为前端模拟 | T02、T12 |
| 奖池目录 | [catalog](../services/api/src/catalog/catalog.service.ts)：首页、奖池、创作者读取 | 服务端已实现；供给仍依赖 seed，缺发布管理 | T03、T05 |
| 商家／画师 | [独立资料服务](../services/api/src/admin/supply.service.ts)、[署名服务](../services/api/src/admin/attribution.service.ts) | 独立资料、合作、作品多署名、奖池商家归属及 App 展示已接入；旧 Creator 仅保留兼容，实际存量映射、合同授权及旧字段退场待完成 | T03a／T03b／T03c |
| 作品建档 | [建档服务](../services/api/src/admin/artwork.service.ts)、[后台页面](../apps/admin/src/components/Artworks.tsx) | 图片草稿建档、查询、编辑与归档，含并发／审计和引用保护；历史作品只读；母版上传与奖池发布仍未实现 | T05a |
| 扭蛋引擎 | [gacha](../services/api/src/gacha/gacha.service.ts)：事务、行锁、保底、库存、权益、幂等回执 | 服务端及本地数据库／HTTP 主线回归通过；仍需业务规则定稿及管理发布 | T01、T05 |
| 钱包／流水 | [wallet](../services/api/src/wallet/wallet.service.ts) | 读取、开发入账已实现；真实支付、退款和后台账务操作未闭环 | T07 |
| 个人作品资产 | [assets](../services/api/src/assets/assets.service.ts)：Owned、Entitlement | 服务端列表已实现；未打通资产→打码→下载 | T09 |
| 文件交付 | [storage](../services/api/src/storage/storage.service.ts)：按有效权益签名专属成品 | T09a 已移除母版／任意文件回退，校验期限、次数、类型和成品绑定；母版上传、打码产物管线与真实存储交付仍待完成 | T05、T09 |
| 会员 | [membership](../services/api/src/membership/membership.service.ts)：有效期及每日配额 | 服务端只读和开通辅助逻辑已实现；支付、运营定价、水印额度待补 | T07、T10 |
| 水印编辑器 | [editor](../apps/mobile/src/app/watermark/editor.tsx)、[store](../apps/mobile/src/store/watermark-editor.ts) | H5 本地实现：图层、文字、图片、绘画入口、撤销、效果与导出；原生画笔占位 | T04 |
| 流程保存／套用 | [compileFlow](../packages/shared/src/watermark-engine.ts)、[apply](../apps/mobile/src/app/watermark/apply.tsx) | 本地保存配方、替换槽位、Canvas 输出；不是流程购买或服务端执行 | T04、T06、T08 |
| 流程商品与购买 | [commerce 契约](../packages/shared/src/commerce-contract.ts)仅有 topup、membership | 待建设：正式流程商品、版本、审核、订单及授权 | T06、T07 |
| 图像 Worker | [worker](../services/worker/README.md)仅 README | 待建设：渲染、任务状态、幂等重试与失败补偿 | T08 |
| 版权溯源 | 权益生成 traceId，Prisma 预留 WatermarkTrace | 没有图内盲水印嵌入／提取管线；不能把随机 ID 等同于隐形水印 | T09（具体范围依 D04） |
| 首页运营 | [目录聚合](../services/api/src/catalog/catalog.service.ts)、[活动配置](../apps/mobile/src/lib/events.ts) | 目录部分真实；广告、活动与部分推荐仍硬编码，无运营后台 | T11 |
| 管理后台 | [AdminShell](../apps/admin/src/components/AdminShell.tsx)、[登录](../apps/admin/src/app/login/page.tsx) | 独立账号／会话／审计、真实登录与退出、owner/viewer、真实看板、商家／画师及双向合作面板已通过回归；已有 standalone 容器与发布门禁，实际部署见后台部署记录；其他业务菜单待建 | T02、T03、T05、T06、T07、T11 |
| 收藏／浏览 | [collections](../apps/mobile/src/store/collections.ts) | 本地持久化，无账号级服务端同步 | T12 |
| 社区／秀图 | [community](../apps/mobile/src/store/community.ts)、[showcase](../apps/mobile/src/store/showcase.ts) | 模拟内存状态；不进入当前一期核心验收 | D09 |
| 情侣／闺蜜绑定 | [bond](../services/api/src/bond/bond.service.ts) | 服务端已有邀请、接受、解除；首发入口及并发规则仍需确定 | D09 |

## 3. 需要优先处理的技术问题

| 编号 | 已观察到的问题及影响 | 处理归属 |
| --- | --- | --- |
| R01 | 商家与画师的独立模型、合作、署名和目录已接入；真实存量补录、合同授权和旧 Creator 字段退场尚未完成；母版供稿与发布接 T05 | T03 后续／T05 |
| R02 | 本轮已修复：订单、支付交易、钱包账本、会员及赠钻同事务提交；失败回滚，重试与并发不重复发放。历史完成态订单不自动补发，需核账 | T07 履约基础已验证 |
| R03 | 本轮已增加渠道＋externalId 唯一约束及订单渠道校验；Apple 校验路径仍仅提取 productId，完整验签及应用／环境／购买人绑定尚未完成 | T07 部分修复 |
| R04 | 微信／支付宝只检查凭证和建立本地订单；未实现实际渠道请求及回调。App 下单后只显示支付提示，未调用购买 SDK | T07 |
| R05 | [签名下载](../services/api/src/storage/storage.service.ts)已限制为有效权益的专属成品；旧文件未自动绑定，缺成品时拒绝下载。尚缺可信打码生成、产物确认与实际文件验收，不能声称已完成强制打码交付 | T08、T09 后续 |
| R06 | [生产 Compose](../infra/docker/docker-compose.prod.yml)已显式映射支付／S3／后台变量，配置传递回归通过；实际凭证及云端业务联调仍待验收 | T13 |
| R07 | [Dockerfile](../services/api/Dockerfile)已改为迁移失败拒绝启动，增加上下文白名单；重试、停止信号及真实 Docker 上下文回归已通过 | T13 |
| R08 | 流程配方及图片以本地状态保存，素材可能是 data URL；不能支撑多人发布、跨设备购买、正式资产权限和持久化出图 | T04、T06、T08 |
| R09 | [CI](../.github/workflows/ci.yml)已包含 PostgreSQL、后台浏览器和部署保护；API／H5 部署依赖同一 SHA 的完整 CI。H5 资料编辑自动化已接入，原生及其余业务功能自动化仍待建，远端执行状态见本轮验证记录 | T01、T02、T13 |
| R10 | [题材分类](../apps/mobile/src/lib/pool-meta.ts)按 ID 派生模拟标签；真实接口模式下仍有静态榜单、活动和运营占位，不能直接当正式内容上线 | T05、T11、T12 |
| R11 | 已新增 admin 容器、同提交 CI、版本／资源／代理验收及生产镜像浏览器测试；公网 HTTPS 仍待备案及证书，当前访问方式见后台部署记录 | T13 后台部署 |

`commerce/status.ready` 只检查字符串是否非空；不验证渠道可达、密钥有效、SDK、回调或履约。因此“只差认证后填密钥”这一旧结论不成立。

## 4. 当前自动化验证基线

作品建档将数据库／HTTP 扩展为 13 个文件、70 项检查，后台扩展为 7 条旅程；H5 保留 4 条旅程，部署保护为 29 项。当前工作包的执行结果见[建档记录](verification/2026-09-09-product-drafts.md)。前一已部署版本包含 63 项数据库／HTTP、6 条后台和 4 条 H5 回归，见[署名与归属记录](verification/2026-09-09-catalog-attribution.md)。真机和真实支付仍未验收。

| 检查 | 结果 | 限制 |
| --- | --- | --- |
| shared／API 构建 | 通过 | 编译新增后台模块、测试入口及共享契约 |
| mobile 类型检查 | 通过 | 未构建／运行原生包 |
| admin 类型检查与 Next 生产构建 | 通过 | 浏览器测试实际使用生产构建，不是只运行开发服务器 |
| mobile ESLint | 本轮通过 | 其他包未配置 lint |
| shared Vitest | 11 个文件、58 个用例通过 | 包含后台登录、权限注入、资料字段与版本边界契约 |
| API Node test runner | 78 个通过，16 个集成入口跳过，0 失败 | 默认命令不连数据库；真实集成另用专用入口验收 |
| PostgreSQL／真实 HTTP 集成 | 11 个文件、56 项检查通过，0 失败、0 跳过 | 临时 PostgreSQL 16；含父测试及其子场景，不等于 56 个独立端点 |
| 数据库迁移及模型一致性 | 本地 8 份迁移、空白库、两种旧模型及支付重复记录保护回归通过，Prisma diff 无差异 | 前轮服务器备份恢复及履约迁移已通过；第 8 份迁移的发布结果见合作关系验证记录 |
| 部署保护 | 27 项通过 | 包含真实 Docker 上下文、后台版本／资源、日志过滤及恢复失败保护 |
| Admin Playwright | 5 条旅程通过，具体耗时见本轮验证记录 | Chromium、真实 API／PostgreSQL、Next 生产包；不是原生 App 或全业务验收 |
| App H5 资料编辑自动化 | 3 条旅程通过 | 真实登录、昵称保存、刷新、失败重试与游客跳转；不能替代原生或水印业务验收 |
| 后台初始化命令 | 临时空白库首次创建所有者成功，再次执行拒绝；实际服务器首个 owner 已初始化并实测登录 | 真实凭证只保存在本机私有记录，不进入 Git |
| OpenAPI 导出 | 已重新生成并检查后台 Cookie 安全声明和资料 schema | 仍使用手写前端 client |

合作关系用例验证多商家关联、双向查询、解除恢复、陈旧请求、归档锁等待及审计回滚；浏览器用内存中的真实登录会话验证业务，独立登录／错误密码／退出用例和生产限流保留。

数据库用例包含钱包流水、用户隔离、抽取并发／回滚、完整 App 账号与资产 HTTP 旅程。新增后台旅程覆盖普通用户拒绝、Origin 校验、错误密码、Cookie 与哈希、真实统计、角色越权、实时降权／停用、过期、幂等退出。浏览器用真实合成数据验证同一主线，并查看成功截图；退出后再次进入受保护地址会回到登录页。

本轮发现旧订单迁移给 `skuId` 留下 `legacy` 默认值，与 Prisma 模型不一致。新增补正迁移仅去掉默认值，不修改已有订单；新订单已有显式 SKU 写入。专用集成入口增加迁移后的模型比较门禁，避免后续继续累积结构漂移。

测试入口：[test-postgres.ts](../services/api/src/scripts/test-postgres.ts)、[Playwright 配置](../playwright.config.ts)。JUnit 分别在 `services/api/test-results/postgres.xml` 和根 `test-results/admin-e2e.xml`；后台截图在 `test-results/admin-dashboard.png`，HTML／失败 trace 在 `playwright-report/`。测试后已确认后台账号／会话／用户／奖池夹具归零，测试服务退出；容器由本任务专门创建并负责清理，不操作原有数据库服务。

本机 Node 为 24.15.0，仓库及 CI 使用 Node 22。后台基础阶段加入了 Playwright；T13 使用冻结锁文件在干净副本完整安装（包含 Prisma 生成），并把禁止任务隐式重装依赖的设置固定到 workspace。已建立 Node 22 镜像构建验证；具体结果见本轮记录；服务器健康不代表支付、短信、原生包及全业务已经验收。

## 5. 工作区与文档治理结果

原有 5 个文件分别负责个人中心入口、资料编辑页、App API 接缝、会话 store、账号服务测试。本轮已检查并修复 H5 错误不可见、游客深链、模拟用户资料重置和签名刷新丢失，新增按账号保存的本地签名草稿。昵称已通过真实 API／数据库／浏览器验证；签名仍仅保存在本设备，头像上传尚未接通。合并与实际部署以当前提交对应的流水线为准。

前轮已整理需求、现状、架构、任务、测试和验收文档，并将旧计划保存至[历史快照](archive/2026-09-07/README.md)。随后完成 T01 回归地基、T02 后台基础和 T13 部署前置保护；原有资料编辑在本轮经用户授权纳入。已更新公司主体／阿里云／中国大陆双端的申请清单、两人倒排计划及任务状态，历史快照继续保留。
