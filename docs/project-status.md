# 开发现状与差距

核对日期：2026-09-08。当前代码提交 `73d5061` 已通过完整 CI，API／H5 自动部署成功，22:36 外部健康与版本核验通过，见[资料管理验证](verification/2026-09-08-supply-profiles.md)。前轮履约修复 `48d1484` 的证据保留在[履约验证](verification/2026-09-08-order-fulfillment.md)。本地、CI、API／H5 发布和后台页面发布分别记录；本轮新增多对多合作关系，验证进展见[合作关系记录](verification/2026-09-08-merchant-artist-relations.md)。后台页面自动部署、真实渠道与原生真机仍未验收。

## 1. 状态判定

已部署代码 `73d5061` 包含前轮订单原子履约、交易去重及钱包／会员并发修复，以及本轮商家和画师独立资料接口。本轮新增合作关系，数据库／HTTP 扩展至 56 项，后台 5 条旅程通过；后台页面尚无发布链路，本轮验证与发布结果见[合作关系记录](verification/2026-09-08-merchant-artist-relations.md)。用户已确认画师可关联多个商家，一期资料和合作关系由平台后台维护；合作关系已实现双向维护；作品署名与 App 目录接入仍待建设，真实支付渠道和原生真机仍未验收。

- **服务端已实现**：有真实 API／数据库逻辑；不自动表示已上线验收。
- **部分实现**：已有基础模块，关键业务步骤或安全一致性仍未闭环。
- **本地实现／模拟**：可交互但不能作为跨账号、跨设备的正式业务依据。
- **待建设**：缺少相应生产模块。表或枚举预留不算业务完成。

## 2. 一期能力盘点

| 能力 | 当前证据 | 状态与缺口 | 对应任务 |
| --- | --- | --- | --- |
| 手机账号 | [auth](../services/api/src/auth/auth.service.ts)：注册、密码／OTP 登录、刷新轮换、注销、自助改密换号 | 服务端已实现；生产短信及端到端行为待验收，第三方登录仍为前端模拟 | T02、T12 |
| 奖池目录 | [catalog](../services/api/src/catalog/catalog.service.ts)：首页、奖池、创作者读取 | 服务端已实现；供给仍依赖 seed，缺发布管理 | T03、T05 |
| 商家／画师 | [独立资料服务](../services/api/src/admin/supply.service.ts)、[后台页面](../apps/admin/src/components/SupplyProfiles.tsx) | 已实现独立资料、多对多合作关系、解除恢复、双向查询、权限、审计和并发保护；奖池仍读旧 Creator，署名与目录接入待建 | T03a／T03b；T03 未完成 |
| 扭蛋引擎 | [gacha](../services/api/src/gacha/gacha.service.ts)：事务、行锁、保底、库存、权益、幂等回执 | 服务端及本地数据库／HTTP 主线回归通过；仍需业务规则定稿及管理发布 | T01、T05 |
| 钱包／流水 | [wallet](../services/api/src/wallet/wallet.service.ts) | 读取、开发入账已实现；真实支付、退款和后台账务操作未闭环 | T07 |
| 个人作品资产 | [assets](../services/api/src/assets/assets.service.ts)：Owned、Entitlement | 服务端列表已实现；未打通资产→打码→下载 | T09 |
| 文件交付 | [storage](../services/api/src/storage/storage.service.ts)：按用户权益找文件并签名 | 部分实现；缺母版上传管理及打码产物管线，存在原始母版回退 | T05、T09 |
| 会员 | [membership](../services/api/src/membership/membership.service.ts)：有效期及每日配额 | 服务端只读和开通辅助逻辑已实现；支付、运营定价、水印额度待补 | T07、T10 |
| 水印编辑器 | [editor](../apps/mobile/src/app/watermark/editor.tsx)、[store](../apps/mobile/src/store/watermark-editor.ts) | H5 本地实现：图层、文字、图片、绘画入口、撤销、效果与导出；原生画笔占位 | T04 |
| 流程保存／套用 | [compileFlow](../packages/shared/src/watermark-engine.ts)、[apply](../apps/mobile/src/app/watermark/apply.tsx) | 本地保存配方、替换槽位、Canvas 输出；不是流程购买或服务端执行 | T04、T06、T08 |
| 流程商品与购买 | [commerce 契约](../packages/shared/src/commerce-contract.ts)仅有 topup、membership | 待建设：正式流程商品、版本、审核、订单及授权 | T06、T07 |
| 图像 Worker | [worker](../services/worker/README.md)仅 README | 待建设：渲染、任务状态、幂等重试与失败补偿 | T08 |
| 版权溯源 | 权益生成 traceId，Prisma 预留 WatermarkTrace | 没有图内盲水印嵌入／提取管线；不能把随机 ID 等同于隐形水印 | T09（具体范围依 D04） |
| 首页运营 | [目录聚合](../services/api/src/catalog/catalog.service.ts)、[活动配置](../apps/mobile/src/lib/events.ts) | 目录部分真实；广告、活动与部分推荐仍硬编码，无运营后台 | T11 |
| 管理后台 | [AdminShell](../apps/admin/src/components/AdminShell.tsx)、[登录](../apps/admin/src/app/login/page.tsx) | 独立账号／会话／审计、真实登录与退出、owner/viewer、真实看板及所有者账号列表已通过回归；新增商家、画师资料与双向合作面板；后台页面自动部署待接入，其他业务菜单待建 | T02、T03、T05、T06、T07、T11 |
| 收藏／浏览 | [collections](../apps/mobile/src/store/collections.ts) | 本地持久化，无账号级服务端同步 | T12 |
| 社区／秀图 | [community](../apps/mobile/src/store/community.ts)、[showcase](../apps/mobile/src/store/showcase.ts) | 模拟内存状态；不进入当前一期核心验收 | D09 |
| 情侣／闺蜜绑定 | [bond](../services/api/src/bond/bond.service.ts) | 服务端已有邀请、接受、解除；首发入口及并发规则仍需确定 | D09 |

## 3. 需要优先处理的技术问题

| 编号 | 已观察到的问题及影响 | 处理归属 |
| --- | --- | --- |
| R01 | 商家与画师已能独立建档，但奖池仍使用单 Creator 关系；多对多合作已接入；多画师作品供稿、署名和商家工作入口权限仍待建设 | T03 后续 |
| R02 | 本轮已修复：订单、支付交易、钱包账本、会员及赠钻同事务提交；失败回滚，重试与并发不重复发放。历史完成态订单不自动补发，需核账 | T07 履约基础已验证 |
| R03 | 本轮已增加渠道＋externalId 唯一约束及订单渠道校验；Apple 校验路径仍仅提取 productId，完整验签及应用／环境／购买人绑定尚未完成 | T07 部分修复 |
| R04 | 微信／支付宝只检查凭证和建立本地订单；未实现实际渠道请求及回调。App 下单后只显示支付提示，未调用购买 SDK | T07 |
| R05 | [签名下载](../services/api/src/storage/storage.service.ts)未校验权益期限／剩余次数，并允许回退 original_master；尚不满足确认后的打码交付规则 | T09 |
| R06 | [生产 Compose](../infra/docker/docker-compose.prod.yml)已显式映射支付／S3／后台变量，配置传递回归通过；实际凭证及云端业务联调仍待验收 | T13 |
| R07 | [Dockerfile](../services/api/Dockerfile)已改为迁移失败拒绝启动，增加上下文白名单；重试、停止信号及真实 Docker 上下文回归已通过 | T13 |
| R08 | 流程配方及图片以本地状态保存，素材可能是 data URL；不能支撑多人发布、跨设备购买、正式资产权限和持久化出图 | T04、T06、T08 |
| R09 | [CI](../.github/workflows/ci.yml)已包含 PostgreSQL、后台浏览器和部署保护；API／H5 部署依赖同一 SHA 的完整 CI。H5 资料编辑自动化已接入，原生及其余业务功能自动化仍待建，远端执行状态见本轮验证记录 | T01、T02、T13 |
| R10 | [题材分类](../apps/mobile/src/lib/pool-meta.ts)按 ID 派生模拟标签；真实接口模式下仍有静态榜单、活动和运营占位，不能直接当正式内容上线 | T05、T11、T12 |
| R11 | 当前仅有 API／H5 自动部署，生产 Compose 无 admin 服务；后台生产构建通过不代表后台页面已发布 | T13 后台部署 |

`commerce/status.ready` 只检查字符串是否非空；不验证渠道可达、密钥有效、SDK、回调或履约。因此“只差认证后填密钥”这一旧结论不成立。

## 4. 当前自动化验证基线

本轮已通过类型／lint／单元与 56 项数据库／HTTP 检查。后台、H5 与部署保护的本轮结果见[合作关系记录](verification/2026-09-08-merchant-artist-relations.md)，本轮后台 5 条、H5 3 条旅程均已通过。服务器既有备份恢复演练、旧模型转换和 API／H5 发布证据见前轮验证记录；真机和真实支付仍未验收。

| 检查 | 结果 | 限制 |
| --- | --- | --- |
| shared／API 构建 | 通过 | 编译新增后台模块、测试入口及共享契约 |
| mobile 类型检查 | 通过 | 未构建／运行原生包 |
| admin 类型检查与 Next 生产构建 | 通过 | 浏览器测试实际使用生产构建，不是只运行开发服务器 |
| mobile ESLint | 本轮通过 | 其他包未配置 lint |
| shared Vitest | 11 个文件、58 个用例通过 | 包含后台登录、权限注入、资料字段与版本边界契约 |
| API Node test runner | 76 个通过，16 个集成入口跳过，0 失败 | 默认命令不连数据库；真实集成另用专用入口验收 |
| PostgreSQL／真实 HTTP 集成 | 11 个文件、56 项检查通过，0 失败、0 跳过 | 临时 PostgreSQL 16；含父测试及其子场景，不等于 56 个独立端点 |
| 数据库迁移及模型一致性 | 本地 8 份迁移、空白库、两种旧模型及支付重复记录保护回归通过，Prisma diff 无差异 | 前轮服务器备份恢复及履约迁移已通过；第 8 份迁移的发布结果见合作关系验证记录 |
| 部署保护 | 18 项通过 | 包含真实 Docker 上下文、日志过滤及恢复失败保护 |
| Admin Playwright | 5 条旅程通过，具体耗时见本轮验证记录 | Chromium、真实 API／PostgreSQL、Next 生产包；不是原生 App 或全业务验收 |
| App H5 资料编辑自动化 | 3 条旅程通过 | 真实登录、昵称保存、刷新、失败重试与游客跳转；不能替代原生或水印业务验收 |
| 后台初始化命令 | 临时空白库首次创建所有者成功，再次执行拒绝 | 测试账号已清理；没有初始化生产账号 |
| OpenAPI 导出 | 已重新生成并检查后台 Cookie 安全声明和资料 schema | 仍使用手写前端 client |

合作关系用例验证多商家关联、双向查询、解除恢复、陈旧请求、归档锁等待及审计回滚；浏览器用内存中的真实登录会话验证业务，独立登录／错误密码／退出用例和生产限流保留。

数据库用例包含钱包流水、用户隔离、抽取并发／回滚、完整 App 账号与资产 HTTP 旅程。新增后台旅程覆盖普通用户拒绝、Origin 校验、错误密码、Cookie 与哈希、真实统计、角色越权、实时降权／停用、过期、幂等退出。浏览器用真实合成数据验证同一主线，并查看成功截图；退出后再次进入受保护地址会回到登录页。

本轮发现旧订单迁移给 `skuId` 留下 `legacy` 默认值，与 Prisma 模型不一致。新增补正迁移仅去掉默认值，不修改已有订单；新订单已有显式 SKU 写入。专用集成入口增加迁移后的模型比较门禁，避免后续继续累积结构漂移。

测试入口：[test-postgres.ts](../services/api/src/scripts/test-postgres.ts)、[Playwright 配置](../playwright.config.ts)。JUnit 分别在 `services/api/test-results/postgres.xml` 和根 `test-results/admin-e2e.xml`；后台截图在 `test-results/admin-dashboard.png`，HTML／失败 trace 在 `playwright-report/`。测试后已确认后台账号／会话／用户／奖池夹具归零，测试服务退出；容器由本任务专门创建并负责清理，不操作原有数据库服务。

本机 Node 为 24.15.0，仓库及 CI 使用 Node 22。后台基础阶段加入了 Playwright；T13 使用冻结锁文件在干净副本完整安装（包含 Prisma 生成），并把禁止任务隐式重装依赖的设置固定到 workspace。已建立 Node 22 镜像构建验证；具体结果见本轮记录；服务器健康不代表支付、短信、原生包及全业务已经验收。

## 5. 工作区与文档治理结果

原有 5 个文件分别负责个人中心入口、资料编辑页、App API 接缝、会话 store、账号服务测试。本轮已检查并修复 H5 错误不可见、游客深链、模拟用户资料重置和签名刷新丢失，新增按账号保存的本地签名草稿。昵称已通过真实 API／数据库／浏览器验证；签名仍仅保存在本设备，头像上传尚未接通。合并与实际部署以当前提交对应的流水线为准。

前轮已整理需求、现状、架构、任务、测试和验收文档，并将旧计划保存至[历史快照](archive/2026-09-07/README.md)。随后完成 T01 回归地基、T02 后台基础和 T13 部署前置保护；原有资料编辑在本轮经用户授权纳入。已更新公司主体／阿里云／中国大陆双端的申请清单、两人倒排计划及任务状态，历史快照继续保留。
