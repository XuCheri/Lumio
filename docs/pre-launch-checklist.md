# 上架前任务清单

> 更新：2026-08-27 ｜ 支付/交付已预开发；上线卡点是认证后的密钥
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
- 背包已拥有列表（`GET /api/me/assets`）与授权资产列表（`GET /api/me/entitlements`）；签名下载 `GET /api/me/entitlements/:id/download` 已预开发（缺 S3 密钥 503 列出变量名）
- 账号自助：忘记密码 / 登录态改密 / 换绑手机 / 改昵称；OTP 与登录按路由限流
- 会员只读视图 `GET /api/me/membership`；情侣/闺蜜 `GET/POST /api/me/bond*`；抽卡历史 `GET /api/gacha/draws`
- 商务状态 `GET /api/commerce/status`（只列出缺失环境变量名）
- 移动端已切真实后端的链路：登录注册、首页/商城/奖池详情、钱包与流水、背包、单抽/五连/抱盒、收集进度、会员展示、绑定、设置页手机号、抽取记录、授权列表；充值会提示缺哪些支付密钥

---

## 1. 范围决策（已拍板）

- [x] **社区 Tab 一期要上。** 需要完整社交后端 + UGC 审核 + 举报工单，前端从 `store/community.ts` 切真。排在支付/交付/账号权威之后。
- [x] **水印坊一期要上。** 需要 `services/worker`、明/盲水印管线、`WatermarkTrace` 落库；原生画笔仍占位。排在支付/交付/账号权威之后。
- [x] **iOS + Android 双端首发。** iOS 必须接 Apple IAP，会员与钻石档位定价按 30%/15% 抽成反算；安卓上架依赖软著。
- [x] **直购 / 购物车维持二期。** `cart.tsx` 保持空占位，一期不做商品直购订单。

本轮已完成：账号自助、会员/绑定服务端权威、抽卡历史、授权列表，以及支付/交付**代码预开发**（缺密钥时接口返回变量名）。上线卡点改为：线下认证通过后把 key 填进环境变量。社区与水印坊仍待单独开模块。直购继续放二期。

---

## 2. 【阻断】认证后的密钥：代码已预留，生产缺 key 就开不了

支付、下载、短信、三方登录的**服务代码已经接上**。`GET /api/commerce/status` 只返回缺失的环境变量名，不会泄露值。填齐对应组即可开通，不必再写一套模块。

本地开发：对象存储可用 docker-compose 里的 MinIO 示例密钥；支付密钥为空时，开发环境充值仍走 `dev-grant`，界面会提示缺哪些变量。

### 2.1 支付（填入后即可走真实下单 / 履约）
- [ ] 【阻断】**Apple IAP**：`APPLE_IAP_BUNDLE_ID`、`APPLE_IAP_ISSUER_ID`、`APPLE_IAP_KEY_ID`、`APPLE_IAP_PRIVATE_KEY`（App Store Connect 内购密钥，组织开发者账号认证后）。并在后台创建与 catalog 一致的商品 ID（`lumio.diamonds.*` / `lumio.membership.*`）。真机 StoreKit 购买回传 `POST /api/commerce/orders/apple`。
- [ ] 【阻断】**微信支付**：`WECHAT_APP_ID`、`WECHATPAY_MCH_ID`、`WECHATPAY_SERIAL_NO`、`WECHATPAY_PRIVATE_KEY`、`WECHATPAY_API_V3_KEY`、`WECHATPAY_NOTIFY_URL`。密钥未填时下单直接 503。统一下单 HTTP 与回调验签随商户号联调。
- [ ] 【阻断】**支付宝**：`ALIPAY_APP_ID`、`ALIPAY_PRIVATE_KEY`、`ALIPAY_PUBLIC_KEY`、`ALIPAY_NOTIFY_URL`。密钥未填时下单直接 503。异步通知验签随应用联调。
- [x] 【阻断】Order / Payment 模块与钻石/会员 SKU、订单履约（入账 / 开通会员）已预开发。
- [x] 【阻断】生产拒绝 `POST /api/me/wallet/dev-grant`；正式到账走已验签订单。
- [ ] 【必要】退款：履约代码可复用账本 `refund_credit`，渠道侧退款仍要商户平台退款 API 权限与密钥。
- [ ] 【必要】人民币计价奖池：仍需先有已支付订单；一期可不上 CNY 池。

### 2.2 文件交付
- [ ] 【阻断】**生产对象存储密钥**（本地 MinIO 已可跑通签名）：`S3_ENDPOINT`、`S3_BUCKET`、`S3_ACCESS_KEY`、`S3_SECRET_KEY`（生产换成阿里云 OSS）。`GET /api/me/entitlements/:id/download` 已按 SigV4 预签名。
- [ ] 【阻断】**奖池母版入库**：`FileVariant.storageKey` 要有 `traced_original` / `original_master`。没上传时接口返回「交付文件尚未入库」，不是缺代码。
- [ ] 【必要】CDN 域名 / 图片变体（缩略图、预览、原图）——运营与 OSS 配置，不是缺下载接口。
- [x] 【必要】个人中心授权列表已切 `GET /api/me/entitlements`。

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
- [x] 【必要】抽取记录可查询：`GET /api/gacha/draws` + 个人中心「抽取记录」页（`draws.tsx`）。数据来自 `GachaDraw`/`GachaDrawResult`。
- [ ] 【必要】UGC 内容审核（若社区上线则升为【阻断】）：无任何审核 API 接入、无举报处理后端。前端 `components/report-sheet.tsx` 是纯 UI。
- [ ] 【必要】隐私合规弹窗与首次启动授权流（个人信息处理告知）。

---

## 4. 【阻断】服务端权威一致性：本地状态与服务端判定不一致

这一类不是「缺功能」，是**已经存在的正确性缺陷**，真实后端下会让用户看到自相矛盾的界面。

- [x] 【阻断】会员态服务端化。`GET /api/me/membership` 为权威来源；开通仍等支付密钥（见 §2.1）。
- [x] 【阻断】情侣/闺蜜绑定服务端化。`GET/POST /api/me/bond*` 邀请、接受、解除；真实模式下绑定页不再接受「任意 6 位」。
- [ ] 【必要】收藏与浏览记录同步：`store/collections.ts` 仅存本地，换设备即丢。
- [ ] 【必要】个人资料统一：`(tabs)/profile.tsx` 跳转到社区 mock 用户 `/u/u-me` 而非 `session.user.id`；`profile/edit.tsx` 写的是社区 store。后端已有 `PATCH /api/auth/me`（改昵称），前端资料页尚未接上。
- [x] 【必要】设置页真实数据：`settings.tsx` 展示登录/换绑后的脱敏手机号。

---

## 5. 【必要】账号体系补齐

注册 / 登录 / 注销之外，自助改密与换绑已接到真实 API。

- [x] 【必要】忘记密码：`POST /api/auth/password/reset`（OTP scene `reset`，重置后撤销全部 refresh 会话）；`forgot-password.tsx` 已发真实请求。
- [x] 【必要】修改密码 / 换绑手机号：`POST /api/auth/password/change`、`POST /api/auth/phone/change`；对应页面已切真。
- [ ] 【必要】三方登录后补绑手机号：`bind-phone.tsx` 仍是本地假成功，随三方登录一起做。
- [x] 【必要】OTP 发送与登录的按路由限流：`POST /auth/otp/send` 5 次/分钟，注册/登录 10 次/分钟，重置密码 5 次/分钟（另有全局 60 次/分钟/IP）。分布式一致性仍依赖 Redis（见 §8）。
- [ ] 【可延后】三方登录：代码会检查下列密钥，认证后填入即可接 SDK。
  - Sign in with Apple：`APPLE_CLIENT_ID`、`APPLE_TEAM_ID`、`APPLE_KEY_ID`、`APPLE_PRIVATE_KEY`
  - 微信：`WECHAT_APP_ID`、`WECHAT_APP_SECRET`
  - QQ：`QQ_APP_ID`、`QQ_APP_KEY`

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
- [x] 【阻断】生产环境密钥与配置管理：JWT / OTP / CORS / 短信在 `config/env.ts` 启动期强校验；支付与 OSS / 三方登录走 `GET /api/commerce/status` 按组检查（见 §2、§11）。
- [ ] 【必要】短信生产网关：`SMS_GATEWAY_URL`、`SMS_GATEWAY_TOKEN`（短信签名认证后；开发环境留空会返回 `devCode`）。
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

## 11. 线下资质 → 认证后要填的 key

明细与进度见 [`TODO.md`](./TODO.md) 第四节。代码侧已预留变量名，**不要把真实密钥提交进 git**。

| 资质 | 通过后填入 |
| --- | --- |
| Apple 组织开发者账号（D-U-N-S） | `APPLE_IAP_*`、`APPLE_CLIENT_ID` / `APPLE_TEAM_ID` / `APPLE_KEY_ID` / `APPLE_PRIVATE_KEY` |
| 域名 + ICP 备案 | 短信签名；`WECHAT_APP_ID` / `WECHAT_APP_SECRET`；`QQ_APP_ID` / `QQ_APP_KEY`；支付回调 URL |
| 软件著作权 | 安卓商店上架（不是 key，是包体权限） |
| 短信签名与通道 | `SMS_GATEWAY_URL`、`SMS_GATEWAY_TOKEN` |
| 微信商户 / 支付宝应用 | `WECHATPAY_*`、`ALIPAY_*` |
| 阿里云 OSS（或其它 S3 兼容）生产桶 | `S3_ENDPOINT`、`S3_BUCKET`、`S3_ACCESS_KEY`、`S3_SECRET_KEY` |
| 隐私政策与用户协议法务审 | 替换 `legal/[doc].tsx` 占位文本（不是 key） |

自检：登录后请求 `GET /api/commerce/status`，`missing` 数组为空的组即已配齐。
