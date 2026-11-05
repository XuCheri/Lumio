# 官网信息发布、审核与付费

更新：2026-11-05。当前源码支持游客直接查看公开姓名、电话和信息全文，有偿信息发布按 **20 元／条**。本轮源码 `119a41b7` 已部署，15 篇／5 个发布方资料已公开；真实浏览器、CI、生产迁移和公网结果见[验收记录](verification/2026-11-05-website-paid-publications.md)。PC／WAP 产品和 API 收款配置均已生效，公开 enabled=true、2000 分、pc＋wap；尚未进行真实付款、回调或退款验收。

## 发布者操作

1. 进入 `/studio.html`，阅读并主动勾选《用户协议》《服务条款》与《隐私协议》，使用光与水账号密码或短信登录。三协议独立链接可访问，默认不勾选。短信沿用已通过生产发送验证的阿里云通道，本轮不重新发送测试短信。
2. 新建画师或商家介绍，填写公开名称、标题、摘要、正文。发布人姓名、联系电话在提交审核前必填；可选城市、其他公开联系方式及平台概念封面。登录手机号不自动公开。
3. 可以先保存非公开草稿；提交审核必须明确确认有权公开姓名、电话和所填信息。表单提交使用确认框，列表直接提交会再次说明公开联系人。修改姓名、电话会清除旧公开确认时间。
4. 首次审核通过后状态为“已审核·待付款”，打开“付款发布”，核对服务端金额 20 元并确认，再生成支付宝订单。价格／渠道未配置时明确显示收款尚未开放，不创建订单。
5. 只有服务端核验成功后才公开。单纯从支付宝返回不代表付款成功；可在订单列表查询、继续付款或申请取消未付款订单。网络异常时先查单，避免重新创建。
6. 同一条信息付费一次，后续编辑会停止旧版展示并重新审核，通过后不重复收费。付款核验时资料已修改／撤回的，保留已付款许可，待重审后公开。费用豁免与付款分别记录，豁免不显示为已付款。
7. 不希望继续公开或审核时可撤回，保留处理记录，之后仍可编辑重提。退款、对账或争议通过官网支持联系方式提供订单号核实，勿发送密码或验证码。

公开目录和详情无需登录、无需付费阅读。草稿、待审、已审核待付款、退回和撤回不公开，授权平台人员可为审核和支持查看必要内容。“画师”和“商家”仅区分类别，不代表平台身份或资质认证。

## 平台审核

后台在受保护 `/website-publications`，owner 可写、viewer 只读。核对公开联系人、正文、作者状态、当前版本及事件记录，再“通过审核”或“退回修改”；退回及下架必须说明原因。

- 首次未付费且未豁免：审核通过进入 `approved`，仍不公开。
- 已付费或有可信减免记录：审核通过进入 `published`。
- 已公开信息可下架，公开接口随即不返回内容。
- 账号注销后隐藏相关公开信息，不能继续批准公开。
- 版本冲突时重新读取，不能把旧决定套用到新内容。

## 状态与并发

| 当前状态                         | 操作                       | 结果                                                      |
| -------------------------------- | -------------------------- | --------------------------------------------------------- |
| 新建                             | 保存草稿                   | `draft`，非公开                                           |
| `draft`／`rejected`／`withdrawn` | 明确公开确认并提交         | `pending`，非公开                                         |
| `pending`，无付款／豁免          | 管理员通过                 | `approved`，待付款且非公开                                |
| `pending`，已付款／豁免          | 管理员通过                 | `published`，公开                                         |
| `approved`                       | 服务端核验付款，版本仍匹配 | `published`，公开                                         |
| 付款成功但资料已修改／撤回       | 服务端核验                 | 订单 `paid_review_required`，保留费用许可，资料不自动公开 |
| `pending`                        | 退回                       | `rejected`，保存原因                                      |
| 任意可编辑状态                   | 保存修改                   | `draft`，新版本须重审                                     |
| 未撤回信息                       | 本人撤回／管理员下架       | `withdrawn`，停止展示或审核                               |

资料修改、提交、撤回与审核携带 `revision`，过期或不允许的状态返回 409。新建资料使用稳定 UUID 重试；支付请求另用稳定 `requestId`，同一次不确定结果继续复用。只有服务端确认订单 `closed` 才清理对应客户端意图，允许同一资料版本新建订单；未确认取消和网络异常不能换号。迟到旧关闭响应不能清除更新的意图。

每账号最多 50 条未完成资料（含 `approved`）和 200 条总资料。公开接口仅白名单字段，不包含作者账号 ID、登录手机号、付款订单、私有审核意见或事件快照。所有用户内容按文本输出。

## 接口与字段

以下均包含 `/api` 前缀。DTO 与 OpenAPI 为精确请求约束来源。

| 路径                                                                 | 权限及作用                                              |
| -------------------------------------------------------------------- | ------------------------------------------------------- | ------------------- |
| `GET /api/website/publications`、`GET /api/website/publications/:id` | 匿名目录及详情；非公开返回 404                          |
| `GET/POST /api/website/me/publications`                              | JWT，本人列表／创建草稿                                 |
| `GET/PATCH /api/website/me/publications/:id`                         | JWT，本人详情／编辑回草稿                               |
| `POST /api/website/me/publications/:id/submit`                       | JWT，`{revision,publicContactConsent:true}`             |
| `POST /api/website/me/publications/:id/withdraw`                     | JWT，`{revision}`                                       |
| `GET /api/admin/website-publications[/:id]`                          | 后台 owner／viewer                                      |
| `POST /api/admin/website-publications/:id/review`                    | 后台 owner，`revision/decision/reason`                  |
| `GET /api/website/payments/config`                                   | 匿名，报价与真实可用状态，不返回凭据                    |
| `GET /api/website/me/publications/:id/payment`                       | JWT，本人资料付款／减免状态和最新订单                   |
| `POST /api/website/me/publications/:id/payment`                      | JWT，`{requestId,revision,terminal:'pc'                 | 'wap'}`，服务端定价 |
| `GET /api/website/me/publication-payments?cursor=<uuid>`             | JWT，本人订单分页恢复                                   |
| `POST /api/website/me/publication-payments/:id/reconcile`            | JWT，核验渠道结果                                       |
| `POST /api/website/me/publication-payments/:id/cancel`               | JWT，关单并核验，未确认不伪称已取消                     |
| `POST /api/website/payments/alipay/notify`                           | 有界表单、RSA2 验签和渠道查单，处理成功才返回 `success` |

资料字段为 `kind/displayName/publisherName/publisherPhone/title/summary/body/city/contactText/coverStyle`；`isDemo` 用于可信演示内容标识。姓名最多 80 字，电话最多 30 字，草稿可空、提交必填；电话允许数字、首位 `+`、空格、括号和短横线。本人／后台另有 `contactConsentAt`、`publicationFeePaidAt`、`feeWaiverReason`，公开接口不展示这些内部记录。

列表返回 `{items,total,page,pageSize}`，API 每页默认 12、最多 50，官网目录请求 18。搜索最多 80 字，页码 1—10000。未知字段、伪造金额或状态、非法枚举、控制字节和超长内容被拒绝。

## 支付配置与边界

官网单独使用 `WEBSITE_*`，不能套用 App 的已开通状态。示例和 Compose 已列出：

- `WEBSITE_PUBLICATION_PRICE_FEN=2000`。
- `WEBSITE_ALIPAY_ENABLED`、`WEBSITE_ALIPAY_PC_ENABLED`、`WEBSITE_ALIPAY_WAP_ENABLED`，只有实际开通并配置完成才启用。
- `WEBSITE_ALIPAY_APP_ID`、`WEBSITE_ALIPAY_SELLER_ID`、`WEBSITE_ALIPAY_ENVIRONMENT`。
- `WEBSITE_ALIPAY_PRIVATE_KEY`、`WEBSITE_ALIPAY_PUBLIC_KEY`，真实值仅保存在受保护配置。
- `WEBSITE_ALIPAY_NOTIFY_URL=https://litewater.cn/api/website/payments/alipay/notify`。
- `WEBSITE_ALIPAY_RETURN_URL=https://litewater.cn/studio.html`。

本轮签约管理现场确认 PC／WAP 产品均已生效，应用已上线且可调用相关产品。11 项独立配置已安全写入权限 600 的服务器文件，并保留旧配置备份；同一 `119a41b7` 镜像的 API 仅重建后 healthy，公开配置已确认 enabled=true／pc＋wap／2000 分。当前运行容器原生环境向真实官方网关只读查询不存在交易及原字节验签成功，未临时覆盖环境，未创建订单或扣款。自动化使用临时 RSA 密钥、专用数据库和隔离网关替身，不连接真实支付宝、不扣款。回调、主动查询及重放均核对应用、收款方、订单、交易号和整数分金额；核验与费用许可／资料公开同事务处理。付款成功页面或浏览器参数本身不能发放公开许可。

## 首批内容与导入

用户提供并授权 4 名真实联系人及公司资料：左雨佳、陈星（画师），郭家屿、杨嘉玮（商家个人），光栖水野（河北）文化传媒有限公司（公司商家），每个发布方 3 篇共 15 篇，统一由 1 个现有真实账号代维护。**不能表述为 5 家公司、5 个已注册账号或 5 个付费客户。** 原始电话不写进 Git 文档。

首批邀请内容使用真实费用豁免原因，生成事件及后台审计，不生成支付宝订单或伪造付款。导入脚本默认预览，正式执行需 `--apply --confirm-public-consent` 和受保护输入文件、现有账号标识；稳定 UUID 保证重跑不重复，归属或内容变更时拒绝覆盖。生产预览识别 15 条，正式导入 15 条，幂等重跑新增 0／已存在 15；公开接口已核对 15 篇及 5 个发布方，仍仅 1 个维护账号，0 新账号、0 付款交易。

## 复现与验收

仅使用显式专用 `TEST_DATABASE_URL`（库名 `lumio_test`／`lumio_test_*`），不得回退到生产数据库。按锁定 Node／pnpm 安装依赖并生成 Prisma 客户端后，可执行：

```sh
node --test tests/website/api-session.test.mjs
pnpm --filter @lumio/api build
pnpm --filter @lumio/admin typecheck
pnpm test:website
python3 tests/deploy/test_company_website.py
```

真实浏览器服务使用 API 3431、后台 3432、官网 3433，短信 mock、临时支付验签／网关 fixture；本轮最终结果见验收记录，不能把跳过或 mock 结果写成真实渠道通过。测试后清理本次临时服务和数据，保留用户原有进程。

## 当前上线状态

- API／Admin 源码 `119a41b7`，生产迁移 27→29，服务 healthy；静态版本 `20261105-119a41b` 的 20 文件 HTTP 摘要验证通过。
- 公网 24 项静态／访问检查通过，15 篇姓名、电话、正文与受保护源资料一致，未泄露私有账号或支付元数据。
- 本轮真实浏览器和官网 CI 均单次 5/5；部署检查 38/38、生产镜像浏览器／PostgreSQL 回归 1/1 通过。其他模块失败已记录，整条 CI 仍不是成功状态。
- 真实付款、回调和退款尚未验收，不能把产品签约、密钥配置或只读网关验签当成已实付。

正式域名的 1440／375 双视口浏览器验收已通过，公开 15 篇资料、5 个联系人、详情全文、三协议和收款配置均已核对，未见横向溢出或 pageerror；完整证据见本轮验收记录。
