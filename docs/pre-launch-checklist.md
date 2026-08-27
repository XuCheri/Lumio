# 上架前任务清单

> 更新：2026-08-26 ｜ 依据：对 `services/api`、`apps/mobile`、`apps/admin`、`services/worker` 的一次全量代码审计
>
> 本文只回答一个问题：**从今天到正式上线，还差哪些功能点。**
> 通用backlog、历史 PR 记录与线下资质进度见 [`TODO.md`](./TODO.md)；阶段划分见 [`roadmap.md`](./roadmap.md)。
>
> 标记约定：`【阻断】` = 不做完就无法提审或上线即出事故；`【必要】` = 上线前应完成，否则体验/口碑受损；`【可延后】` = 可进二期。

---

## 0. 现状基线（已经真实跑通的部分）

这些不用再排期，仅作为判断依据：

- 手机号注册 / 密码登录 / 验证码登录 / token 刷新与重放检测 / 登出 / **账号注销**（`services/api/src/auth`）
- 目录只读接口：首页聚合、奖池列表与详情、创作者（`services/api/src/catalog`）
- 扭蛋抽取引擎：Serializable 事务 + 幂等键 + 库存行锁防超卖 + 保底 + 概率快照与种子摘要 + 会员每日免费 + 双人池门禁（`services/api/src/gacha`）
- 钱包与账本只读、收集进度查询（`services/api/src/wallet`、`GET /api/gacha/pools/:poolId/progress`）
- 背包已拥有列表（`GET /api/me/assets`）
- 移动端已切真实后端的链路：登录注册、首页/商城/奖池详情、钱包与流水、背包、单抽/五连/抱盒、收集进度

---

## 1. 需要先拍板的范围决策

排期之前必须先定，否则下面的工作量会翻倍。

- [ ] **社区 Tab 一期是否上？** 后端 `Post/Comment/PostLike/Follow/Topic` 五张表全是空壳，前端整个社区跑在 `store/community.ts` 内存假后端上。上则需要新增一个完整的社交后端 + UGC 内容审核 + 举报工单；不上则需要隐藏 Tab（参考一期隐藏直购的做法）。
- [ ] **水印坊一期是否上？** 服务端合成、盲水印嵌入/提取、`services/worker`、`WatermarkTrace` 表全部未建；原生端画笔仍是占位（`components/watermark/paint-surface.tsx`）。
- [ ] **首发平台是 iOS + Android 双端，还是先安卓？** iOS 强制 Apple IAP 且抽成会直接影响会员与钻石档位定价；安卓上架需要软著。
- [ ] **直购/购物车二期恢复的决定是否维持？**（`cart.tsx` 目前是空占位）

---

## 2. 【阻断】支付与交付：现在上线用户付不了钱，也拿不到东西

这是最硬的一块，两个洞都会让产品在生产环境不成立。

### 2.1 真实支付
- [ ] 【阻断】接入 Apple IAP：客户端购买流程 + 服务端票据校验 + 掉单补偿。现状：`apps/mobile` 无任何 IAP 依赖，`components/recharge-sheet.tsx` 调的是开发接口。
- [ ] 【阻断】接入安卓支付（微信 / 支付宝）：下单、支付回调、验签、幂等入账。
- [ ] 【阻断】建 `Order` / `Payment` 模块。两张表在 `schema.prisma` 里已存在但注释写着「M3 用，先建表」，无任何服务代码。
- [ ] 【阻断】下线 `POST /api/me/wallet/dev-grant`，或确认其生产环境拒绝逻辑无法被绕过（`services/api/src/wallet/wallet.service.ts`）。当前生产直接抛「支付尚未接入」，等于**生产环境无法充值**。
- [ ] 【阻断】会员订阅走真实支付：`membership.tsx` 现在调本地 `subscribe()`，并且**本地直接发钻石**。客户端发币必须彻底移除。
- [ ] 【必要】退款链路：`LedgerEntryType.refund_credit` 已在 schema 与 DTO 中定义，但从未被写入。
- [ ] 【必要】人民币计价奖池：`gacha.service.ts` 目前对 CNY 池直接拒绝并提示「请先创建支付订单」，需要订单流补齐或确认一期不上 CNY 池。

### 2.2 文件交付（用户抽到的东西要能拿到手）
- [ ] 【阻断】对象存储接入：`services/api` 无任何 S3/MinIO 客户端，`FileVariant.storageKey` 从未被写入。MinIO 目前只存在于本地 docker-compose。
- [ ] 【阻断】签名下载接口 + `Entitlement` 状态流转：抽卡已经在写 `Entitlement` 行，但没有任何列表或下载接口，`EntitlementStatus` 的 `downloadable`/`downloaded` 永远不变。**现在抽到的图，用户下载不了。**
- [ ] 【必要】`GET /api/me/assets` 补下载地址与授权信息（现在只返回奖品快照）。
- [ ] 【必要】CDN 与图片变体（缩略图/预览图/原图分级）。
- [ ] 【必要】个人中心的授权资产展示改真实数据：`(tabs)/profile.tsx` 现在读 `api.getEntitlements`，那是纯 mock。

---

## 3. 【阻断】提审物料与合规

### 3.1 打包物料
- [ ] 【阻断】应用图标与自适应图标：`apps/mobile/app.json` 目前**只有启动屏背景色，没有 `icon`**，无法提审。
- [ ] 【阻断】权限用途文案：项目用了 `expo-image-picker`，但 `app.json` 无 `ios.infoPlist`（缺 `NSPhotoLibraryUsageDescription` 等），也无安卓权限声明。iOS 会直接被拒。
- [ ] 【阻断】EAS 构建配置与双端 RC 包（`eas.json` 缺失）。
- [ ] 【必要】商店素材：截图、预览、描述、分级问卷、隐私清单（App Privacy / 安卓数据安全表单）。
- [ ] 【必要】版本号与构建号策略（现在 `version: 0.1.0`）。

### 3.2 法律与盲盒合规
- [ ] 【阻断】正式法律文本替换占位：`apps/mobile/src/app/legal/[doc].tsx` 五份文档（用户协议、隐私政策、水印说明、使用说明、版权说明）全部标注「占位文本」。需法务出正式版。
- [ ] 【阻断】盲盒概率公示合规复核（待法务确认适用条款）。技术侧已具备条件：奖池详情展示服务端下发的真实 `rate`，抽取时落 `probabilitySnapshot` + `probabilitySnapshotHash` + `seedDigest`，可作为可追溯材料。需确认公示位置、措辞与留存期限是否满足监管与 Apple 对 loot box 概率披露的要求。
- [ ] 【阻断】未成年人保护与年龄验证：`User.ageVerified` 字段在 API 里暴露，但**从未被写入也从未被校验**，前端也没有任何验证界面。盲盒类业务对未成年人有额外限制，需法务确认方案（实名、监护人同意、消费限额）。
- [ ] 【必要】抽取记录可查询：无抽卡历史接口。合规与客诉都需要，数据已完整落在 `GachaDraw`/`GachaDrawResult`。
- [ ] 【必要】UGC 内容审核（若社区上线则升为【阻断】）：无任何审核 API 接入、无举报处理后端。前端 `components/report-sheet.tsx` 是纯 UI。
- [ ] 【必要】隐私合规弹窗与首次启动授权流（个人信息处理告知）。

---

## 4. 【阻断】服务端权威一致性：本地状态与服务端判定不一致

这一类不是「缺功能」，是**已经存在的正确性缺陷**，真实后端下会让用户看到自相矛盾的界面。

- [ ] 【阻断】会员态服务端化。`store/membership.ts` 是本地假后端；`draw-flow.ts` 在真实模式下跳过本地会员校验，但服务端会按真实 `Membership` 表判定每日免费额度 —— 本地显示「今日还有免费次数」而服务端拒绝的场景必然出现。
- [ ] 【阻断】情侣/闺蜜绑定服务端化。`store/bond.ts` 本地绑定，服务端 `boundOnly` 奖池读的是真实 `Bond` 表，且**没有任何创建绑定的接口** —— 前端显示已绑定、抽卡被服务端拒绝。
- [ ] 【必要】收藏与浏览记录同步：`store/collections.ts` 仅存本地，换设备即丢。
- [ ] 【必要】个人资料统一：`(tabs)/profile.tsx` 跳转到社区 mock 用户 `/u/u-me` 而非 `session.user.id`；`profile/edit.tsx` 写的是社区 store 而不是真实用户资料（后端也缺资料更新接口）。
- [ ] 【必要】设置页真实数据：`settings.tsx` 手机号硬编码为 `138****0000`。

---

## 5. 【必要】账号体系补齐

后端已有的只是「注册 / 登录 / 注销」三件套，账号自助管理基本是空的。

- [ ] 【必要】忘记密码：`forgot-password.tsx` 走 `api.resetPassword`，该方法**只 delay 后返回成功，不发任何请求**；后端也无 `reset` scene 的路由。用户丢密码即失去账号。
- [ ] 【必要】修改密码 / 换绑手机号 / 绑定手机号：`change-password.tsx`、`change-phone.tsx`、`bind-phone.tsx` 全部本地假成功，后端无对应路由。
- [ ] 【必要】OTP 发送与登录的按路由限流：全局 60 次/分钟/IP，但 `POST /auth/otp/send` 与登录接口没有独立 `@Throttle`（`OtpStore` 只有 60 秒重发冷却 + 5 次尝试上限）。短信费用与撞库风险。
- [ ] 【可延后】三方登录（微信 / QQ / Apple）：`AuthIdentity` 表与 `AuthProvider` 枚举已建但从未写入，前端三方登录全是模拟。**Apple 登录在 iOS 上若提供了其他三方登录则为强制项**，需与范围决策一起定。

---

## 6. 功能模块补齐（按 Tab）

### 6.1 社区（整体未建 —— 见范围决策）
- [ ] 后端：帖子 / 评论 / 点赞 / 收藏 / 关注 / 话题 / feed 流 / 通知
- [ ] 前端切真：`(tabs)/community.tsx`、`post/[id].tsx`、`topic/[id].tsx`、`u/[id].tsx`、`community/compose.tsx`、`search.tsx` 的用户与帖子分支
- [ ] 【必要】通知中心：`notifications.tsx` 是硬编码种子数据；无 `expo-notifications`，无推送通道

### 6.2 水印坊（整体未建 —— 见范围决策）
- [ ] `services/worker`：目前**只有一个 README，连 `package.json` 都没有**，全仓库零 BullMQ 引用（Redis 已在 docker-compose 里但 API 未连接）
- [ ] 明水印服务端合成、盲水印嵌入/提取、`WatermarkTrace` 落库与反查
- [ ] 水印模板与套组改服务端下发（现在 `watermark-series.tsx` 是硬编码数组）
- [ ] 原生端画笔（`paint-surface.tsx` 注释：原生占位，画笔走 Skia）

### 6.3 运营内容
- [ ] 【必要】活动会场改服务端配置：`lib/events.ts` 与 `event/[id].tsx` 是硬编码活动文案与 ID
- [ ] 【必要】排行榜：`ranking.tsx` 三个 Tab 里「商家榜」「水印榜」完全静态，只有扭蛋销量榜用真实奖池排序
- [ ] 【必要】奖池题材标签改服务端：`lib/pool-meta.ts` 按 id 哈希伪造题材，商城筛选是假的
- [ ] 【必要】奖池详情的相关推荐、赠品、贴纸区块改真实数据（`pool/[id].tsx` 静态数组）
- [ ] 【可延后】秀图福利：`showcase/*` 提交只进内存，刷新即丢；无审核后端

---

## 7. 运营后台（`apps/admin`）

现状：只有两个页面 —— 一个数据全为 0 的占位看板，一个 `setTimeout` 假登录（`login/page.tsx` 留着 `TODO(M1)`）。侧边菜单的 pools / review / creators / members / users / ops 六项**没有任何对应页面**。

- [ ] 【阻断】管理端登录与 RBAC（后端也完全没有 admin 鉴权与角色）
- [ ] 【阻断】奖池管理：创建、物品图上传、概率与保底配置、上下架、定时上新。**目前奖池只能靠 `prisma/seed.ts` 灌数据**，运营无法自助上新。
- [ ] 【阻断】内容审核队列（若社区上线）+ 举报工单 + 封禁
- [ ] 【必要】订单查询与退款、用户查询与封禁、客服工单
- [ ] 【必要】运营位配置：首页海报、活动会场、话题、公告
- [ ] 【必要】数据看板：销量 / 收入 / DAU / 抽卡漏斗
- [ ] 【必要】管理操作审计日志（现在只有账本与抽卡记录是不可变审计流，无通用 admin 审计）
- [ ] 【可延后】画师入驻审核与结算、水印溯源查询工具

---

## 8. 基础设施与可观测

- [ ] 【阻断】生产部署管线打通并演练回滚（已有 `docs/DEPLOY-API.md`、`docs/aliyun-staging-deployment.md`、`deploy/scripts/bootstrap-ecs-backend.sh` 作为基础）
- [ ] 【阻断】生产环境密钥与配置管理（JWT 双密钥、短信网关、CORS 白名单已在 `config/env.ts` 强校验）
- [ ] 【阻断】客户端崩溃与错误上报：`package.json` 里无 Sentry / Firebase / 任何 APM
- [ ] 【必要】服务端日志、指标、告警；接口错误率与抽卡失败率看板
- [ ] 【必要】数据库备份与恢复演练
- [ ] 【必要】Redis 真正接入（当前 API 不连 Redis；OTP 与限流的分布式一致性依赖它）
- [ ] 【必要】埋点与分析（无任何 analytics SDK）
- [ ] 【必要】深链与 universal links：`app.json` 只有 `scheme: "lumio"`

---

## 9. 质量门禁与验收

- [ ] 【必要】E2E 用例（roadmap 里已规划 Playwright）：抽卡、充值到账、下单到资产库、发动态、绑定
- [ ] 【必要】抽卡概率仿真回归（大样本验证实际出货分布贴合公示概率，合规举证用）
- [ ] 【必要】账本不变量测试：任意时刻钱包余额 == 账本累加
- [ ] 【必要】压测：抽卡接口并发下的超卖与序列化冲突重试表现
- [ ] 【必要】把 `RUN_PG_INTEGRATION=1` 的 Postgres 集成测试纳入 CI
- [ ] 【必要】真机适配走查：iOS / Android 多尺寸、深浅色、刘海与手势区

---

## 10. 占位内容待替换

沿用 [`TODO.md`](./TODO.md) 第五节，代码位置已核对：

- [ ] 客服真实 QQ 号（`lib/support.ts`，现为 `800000000`）
- [ ] 会员定价 / 每日免费次数 / 折扣（`packages/shared/src/membership.ts`，注意 IAP 抽成）
- [ ] 充值档位定价（`components/recharge-sheet.tsx`，现为 6/30/68/128/328/648）
- [ ] 秀图福利规则与奖励文案
- [ ] 正式美术资源：海报轮播、奖池封面、赠品贴纸、社区内容（现全部 picsum 占位）
- [ ] 扭蛋机中奖跑马灯改真实数据（`components/gacha-machine.tsx` 是伪造的「xxx 抽中了…」）
- [ ] 「潮光之盒」重名拍板（付费池与会员专属池同名）

---

## 11. 线下资质（审批周期长，与开发并行）

明细与进度见 [`TODO.md`](./TODO.md) 第四节。上线强依赖项：

- [ ] Apple 组织开发者账号（依赖 D-U-N-S 编号）
- [ ] 域名 + ICP 备案 —— 微信授权、QQ 网站应用、短信签名的共同前置
- [ ] 软件著作权 —— 安卓各商店上架硬要求，办理 1~2 个月
- [ ] 短信签名与通道（依赖备案域名）
- [ ] 微信开放平台认证 / QQ 互联（若上三方登录）
- [ ] 隐私政策与用户协议法务审
