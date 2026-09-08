# 架构与演进方案

更新：2026-09-08。需求以[一期需求基线](prd-v1.md)为准；本文件分开描述现状和工程建议。商家／画师与流程建议模型尚未实施；后台身份模块已落地，具体状态见现状文档。

## 1. 保留现有技术地基

采用现有 pnpm workspace + Turborepo + TypeScript 工程。建议继续使用模块化 NestJS 后端，在确有异步图像任务时接入独立 Worker，无需因业务梳理立即拆分微服务或更换前端框架。

| 部分 | 当前结构 | 演进方向 |
| --- | --- | --- |
| App | Expo 56、RN 0.85、Expo Router、NativeWind、React Query、Zustand | 按一期业务整理导航与页面；API 数据和编辑器本地状态各自明确归属 |
| 后台 | Next.js 14、Ant Design 5 | 在现有布局上实现权限及业务管理页面 |
| API | NestJS 11、Express、Prisma 6、PostgreSQL | 按业务模块扩展；交易保持一致性 |
| 共享包 | Zod 契约、领域类型、模拟数据、扭蛋参考逻辑、水印求解器 | 保留纯逻辑与契约；消费方不把模拟数据当生产兜底 |
| Worker | 只有 README | 实现可重试的出图任务；队列与对象存储配合 |
| 基础设施 | 开发 Compose 有 PostgreSQL、Redis、Meilisearch、MinIO | Redis／搜索尚未接入 API；按业务需求启用，不把容器存在写成能力完成 |

## 2. 当前数据与调用路径

```mermaid
flowchart LR
    App[Expo App / H5] --> Client[手写 API 接缝与共享校验]
    Client --> API[NestJS API]
    API --> PG[(PostgreSQL)]
    App --> Local[本地编辑器和模拟状态]
    Local --> Canvas[H5 Canvas 出图]
    API --> Sign[下载预签名逻辑]
    Admin[Next.js 后台] --> AdminAPI[后台会话及管理 API]
    AdminAPI --> PG
    Worker[Worker 待实现]
```

- App 使用 `EXPO_PUBLIC_API_BASE` 决定已接入业务走真实接口还是模拟。真实模式不代表所有模块都已切真。
- React Query 存服务端查询结果，受保护数据按账号 ID 分桶；Zustand 保存会话、编辑器及若干模拟业务状态。
- 后台通过同源反向代理访问独立 `/api/admin` 路由，以数据库会话和 HttpOnly Cookie 鉴权；普通 App JWT 不具备后台身份。`AdminAccount`、`AdminSession`、`AdminAuditLog` 已落地，角色目前为所有者／只读员，商家数据范围随后扩展。
- API 启用统一校验、JWT 守卫和限流。OTP 存在 PostgreSQL；限流当前没有 Redis 共享存储。
- 服务端抽卡使用自己的事务实现，共享包里的抽卡函数是前端模拟参考，不能替代服务端判定。
- OpenAPI 来自 Nest 装饰器；App client 当前为手写，没有生成式 client。

## 3. 供给侧模型：拆分商家与画师

### 当前限制

[Prisma schema](../services/api/prisma/schema.prisma)中的 `Creator` 同时包含画师展示名和店铺名；`Pool.creatorId` 只指向一位 Creator，`Pool.shopName` 又重复保存店铺名称。`Product` 没有独立的画师署名关系。模型不能准确表达本次确认的多商家、多画师协作需求。

### 建议模型

```mermaid
erDiagram
    MERCHANT ||--o{ POOL : publishes
    MERCHANT ||--o{ MERCHANT_ARTIST : cooperates
    ARTIST ||--o{ MERCHANT_ARTIST : joins
    POOL ||--o{ POOL_VERSION : versions
    POOL_VERSION ||--o{ POOL_ITEM : contains
    PRODUCT ||--o{ POOL_ITEM : supplied_as
    PRODUCT ||--o{ PRODUCT_ARTIST : credits
    ARTIST ||--o{ PRODUCT_ARTIST : contributes
```

- `Merchant` 表示运营主体／店铺，自营和入驻都可组织奖池；具体主体与店铺是否一对多待业务确认。
- `Artist` 表示画师资料，与账号关联可选规则待定，不能默认每位画师都已注册。
- `MerchantArtist` 表示合作或签约关系，是否排他、期限及授权范围待确认。
- `ProductArtist` 记录作品署名；一期奖池参与画师可由该版本作品署名聚合，不另外维护易失配的唯一画师字段。
- 业务账号与角色分开；后台使用平台权限，商家工作入口按所属商家限制数据访问。

### 渐进迁移

1. 添加新实体及关联，暂保留旧 Creator 与字段。
2. 根据可核实的真实资料建立映射。旧店铺名不能直接当唯一主体，无法确定的关系进入待补录列表。
3. 新写入路径写新模型，目录 DTO 增加商家与画师列表；App 同步适配。
4. 核对老奖池、作品署名和历史交易展示，必要时补充快照。
5. 完成迁移验收后，另一个变更中移除旧字段。不得在整理文档时直接修改数据库或编造签约关系。

## 4. 建议的 API 业务边界

| 边界 | 当前可复用 | 需要新增或收敛 |
| --- | --- | --- |
| 身份与权限 | `auth` | 后台登录、角色、商家成员及数据归属校验 |
| 商家与画师 | `catalog` 的旧 Creator 读取 | 独立资料、合作关系、作品署名和管理 API |
| 作品与奖池 | `catalog`、`gacha` | 母版上传、审核发布、版本管理；发布后修改生成新版本 |
| 钱包与交易 | `wallet`、`commerce`、`membership` | 渠道闭环、交易去重、原子履约、流程 SKU、退款与额度 |
| 资产与交付 | `assets`、`storage` | 抽取资产到打码任务、交付状态与下载规则 |
| 水印流程 | shared 图层 schema、求解器、App 编辑器 | 草稿、版本、素材引用、发布审核、购买权益与任务 API |
| 首页运营 | 部分目录聚合 | 广告位、展示排序、有效期和可用跳转 |
| 后台管理 | Admin 布局 | 调用上述业务服务的管理入口、权限和操作审计 |

不再以旧 Phase 编号决定目录归属。管理 API 应复用业务服务，避免后台直接绕过库存、权益或账本约束。

## 5. 水印流程：保存、购买、应用

### 可复用的实现

现有 `WatermarkDoc` 是图层文档，`compileFlow` 将其转成带输入槽位的 `WatermarkFlow`，`solveFlow` 按目标尺寸求解。H5 编辑器已有图层、样式、历史操作和 Canvas 导出。

编辑历史和可售流程需要分开：当前历史是本地撤销重做；可售流程是可跨图片使用的配方。栅格绘画、合并图层等已经固化为像素的内容不能假定能重演原始笔画或泛化到任意图片。T04 用真实创作样例确定覆盖范围。

### 建议的持久化实体

| 实体 | 责任 |
| --- | --- |
| Flow | 流程商品身份、所属创作者、销售状态 |
| FlowVersion | 配方、输入槽位、素材版本、预览及渲染能力版本；发布后保持稳定 |
| FlowAsset | 素材对象引用、归属、类型、尺寸、hash；生产流程不长期依赖本地 data URL |
| 流程购买权益 | 关联购买人、订单及确定的流程版本；买断／次数／期限取决于 D05 |
| RenderJob / Export | 输入引用、处理状态、结果文件、失败原因及幂等业务关联 |
| Trace / Audit | 出图与购买归属记录；图内隐形嵌入另行确定，不与普通 trace ID 混同 |

这些是建议实体，不是当前已有表。现有 `Entitlement.flowVersionId` 只是可空字符串，没有流程版本外键；现有权益还强制关联 Product。T06 需明确扩展通用商品权益还是建立流程权益，不能简单填一个 ID 便认定购买链路完成。

### 建议调用路径

```mermaid
flowchart LR
    Editor[创作者编辑] --> Draft[保存草稿与素材]
    Draft --> Publish[验证并发布版本]
    Publish --> Buy[买家购买]
    Buy --> Grant[记录流程权益]
    Grant --> Apply[选择图片并请求应用]
    Apply --> Check[检查归属和使用额度]
    Check --> Queue[持久化任务并入队]
    Queue --> Render[Worker 渲染]
    Render --> Output[记录成品与处理结果]
    Output --> Download[授权下载]
```

- 订单／权益与任务关联可追溯；重复请求、回调和任务重试不能重复收费或扣次数。
- 若使用次数计费，采用可恢复的额度预占／提交／释放流程，具体扣次时机在 D05 确定。
- Worker 采用至少一次执行的可重试任务，业务以幂等状态更新实现一次结果；入队失败需有补偿或 outbox 机制。
- shared 求解器保持纯函数，浏览器 Canvas 不直接搬入 Node 服务；渲染器、字体及效果兼容必须实测。
- 原生出图与原生完整编辑是两项能力，单有服务端出图不能视为原生画笔完成。
- 购买后的底图、文字等输入由买家替换；付费素材和母版访问按权限制约。不可承诺“流程绝不可能被复制”。

## 6. 交易与交付的一致性

当前扭蛋已将扣款、库存、记录和权益放在同一事务内。2026-09-08 的履约修复也将订单、支付交易、钱包账本、会员和赠钻放进同一个数据库事务，最后写完成态；故障时全部回滚，重试从未完成状态恢复。订单锁后重新读取并核对商品、金额、渠道和状态，钱包与会员按固定顺序加锁。`Payment(channel, externalId)` 唯一约束防止同渠道交易跨订单／账号重复使用；历史重复记录会阻止迁移，不自动删改支付证据。

这不代表支付渠道已正式接通。Apple 票据完整验签、应用／环境／购买人绑定、退款通知和真实沙盒测试仍待完成；现有 `fulfilled` 历史订单不自动补发，需先核账，以免重复增加会员期限。验证边界见[履约回归记录](verification/2026-09-08-order-fulfillment.md)。

目标要求：

- 渠道交易标识全局去重，并验证其与订单、商品及购买人的关联；不能只按新订单 ID 去重。
- 订单状态、账本、钱包、会员／购买权益采用同一事务或可恢复的履约流程；完成态只在业务真正履约后写入。
- 金额单位须在契约中明确并验证；现有 `amountCny`／`priceCny` 数值用于人民币元显示，渠道适配不得默认当分使用。
- 作品下载按归属、授权状态、期限及打码规则判定。现有签名服务有回退母版的路径，不能用于证明“强制打码后下载”已实现。
- 数据库约束兜底库存非负和唯一性；业务记录的不可变语义还需权限及写入策略支持，当前迁移未见通用不可变触发器。

## 7. 前端状态与入口治理

- 服务端拥有钱包、会员、购买权益、正式流程、订单和奖池状态；Zustand 保留本地编辑草稿及临时 UI 状态。
- 真实环境禁止在请求失败时自动切模拟数据；模拟模式作为明确的开发／演示模式。
- 将首发入口与功能可用性集中管理；D09 确定后处理社区、绑定和榜单，不在文档阶段删除已实现页面。
- 提交接口变更时同时更新共享契约、OpenAPI 和调用方，逐步清除“未来切真”等过时源码注释。

实施顺序和验收见[路线图](roadmap.md)。
