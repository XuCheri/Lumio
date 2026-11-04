# 官网信息发布与审核

更新：2026-11-04。功能实现和部署结果分别记录；本轮状态见[验收记录](verification/2026-11-04-website-publications.md)。此功能承载真实信息发布，不代表 ICP 经营许可已经获批，也不替代其他业务许可判断。

## 发布者操作

1. 打开官网 `/studio.html`，阅读发布规则与隐私说明，使用光与水账号密码登录。短信登录和注册沿用现有 API，但生产短信 RAM 授权、密钥配置及官网验证码实测尚待完成，不能据测试环境结果宣称正式发码可用。
2. 选择“新建介绍”，选择画师或商家类别，填写公开名称、标题、摘要和正文。城市与联系说明可以留空。主题为平台概念插画，不是作品上传；当前版本仅发布纯文本介绍。
3. “保存草稿”只保存非公开内容；“保存并提交审核”保存后进入待审。也可在“我的发布”中提交已保存的信息。
4. 查看状态及退回原因，修改后重新提交。已公开或待审信息保存修改后立即转草稿；原公开版本停止展示，待审版本退出审核。
5. 不希望继续公开或审核时点击“撤回”。撤回保留记录，之后仍可编辑并重新提交。

草稿不向公众开放，但授权平台人员可以查看和处理。填写的联系说明会随审核通过的信息公开，请仅填写有权公开的工作联系方式；登录手机号不会自动出现在公开页面。

## 平台审核操作

1. 用现有后台账号登录，打开“官网信息审核”（`/website-publications`）。默认筛选待审核，可按类别、状态、名称／标题／摘要搜索。
2. 点击“查看信息”，核对公开名称、正文、联系说明和作者状态；页面展示当前版本、最近意见及最近 50 条处理记录。
3. 待审核信息可“通过并公开”或“退回修改”。退回必须说明原因，发布者会看到该原因。
4. 已发布信息可“下架信息”，下架必须填写原因。下架后公开列表不再返回该信息，公开详情返回 404。
5. 出现版本冲突时，点击“重新读取最新内容”，重新核对后再决定。不能直接把旧审核决定套用到作者新改的内容上。

`owner` 可审核；`viewer` 只读。后端同时校验管理员会话、角色与写请求 Origin，隐藏按钮不能替代服务端权限。账号注销后的信息不再公开，不能继续审核通过。

画师和商家类别不等于身份认证、签约或入驻交易资格；通过内容审核也不会创建现有运营模块中的 `Artist` 或 `Merchant`。不得把审核通过表述为对发布者资质或服务的背书。

## 状态与并发

| 当前状态                         | 操作         | 结果                            |
| -------------------------------- | ------------ | ------------------------------- |
| 新建                             | 保存         | `draft`，非公开                 |
| `draft`／`rejected`／`withdrawn` | 本人提交     | `pending`，非公开               |
| `pending`                        | 管理员通过   | `published`，公开               |
| `pending`                        | 管理员退回   | `rejected`，保存原因            |
| 任意可编辑状态                   | 本人保存修改 | `draft`，新版本须重新审核       |
| 未撤回信息                       | 本人撤回     | `withdrawn`，停止公开或审核     |
| `published`                      | 管理员下架   | `withdrawn`，保存原因并停止公开 |

更新、提交、撤回和审核携带当前 `revision`；状态不允许或版本过期时返回 409。创建表单使用稳定 UUID，应在同一次失败重试中复用，不能响应丢失后重新生成另一条记录。事务写入状态变化及事件快照，管理员操作同时进入后台审计。

每个用户最多保留 50 条草稿／待审／退回信息，总计最多 200 条信息；撤回能减少未处理数量，但不删除历史记录。公开接口仅返回 `published` 且作者账号有效的信息，不提供作者账号 ID、登录手机号、私有审核意见或事件快照。

## 接口

以下路径均包含 API 根前缀，详细 DTO 见 `services/api/src/website-publications/website-publication.dto.ts` 和生成的 OpenAPI。

| 方法与路径                                        | 权限及作用                                                                       |
| ------------------------------------------------- | -------------------------------------------------------------------------------- |
| `GET /api/website/publications`                   | 匿名公开目录，`kind/q/page/pageSize`                                             |
| `GET /api/website/publications/:id`               | 匿名公开详情；非公开或不存在返回 404                                             |
| `GET /api/website/me/publications`                | 用户 JWT，本人列表，可筛 `status/kind/q`                                         |
| `POST /api/website/me/publications`               | 用户 JWT，创建本人草稿                                                           |
| `GET /api/website/me/publications/:id`            | 用户 JWT，本人详情和处理记录                                                     |
| `PATCH /api/website/me/publications/:id`          | 用户 JWT，修改本人信息并转草稿                                                   |
| `POST /api/website/me/publications/:id/submit`    | 用户 JWT，提交审核                                                               |
| `POST /api/website/me/publications/:id/withdraw`  | 用户 JWT，撤回                                                                   |
| `GET /api/admin/website-publications`             | 后台 owner／viewer，审核列表                                                     |
| `GET /api/admin/website-publications/:id`         | 后台 owner／viewer，详情及处理记录                                               |
| `POST /api/admin/website-publications/:id/review` | 后台 owner，`revision/decision/reason`；`decision` 为 `approve/reject/unpublish` |

文本字段为 `kind/displayName/title/summary/body/city/contactText/coverStyle`。城市和联系说明可以为空字符串；正文仅按文本显示。搜索最多 80 字；分页每页默认 12、最多 50，页码范围 1—10000。返回列表为 `{items,total,page,pageSize}`。未知字段、伪造审核字段、非法枚举、控制字节和超长内容被拒绝。

## 复现验证

必须使用专用 PostgreSQL 测试库，名称为 `lumio_test` 或 `lumio_test_*`；测试入口拒绝回退到开发或生产 `DATABASE_URL`。先按项目 Node 版本安装锁定依赖，生成 Prisma 客户端。下例地址为占位符，应换成专用本地测试连接，不要在文档或日志保存生产凭据。

```sh
pnpm install --frozen-lockfile
pnpm --filter @lumio/api prisma:generate
export TEST_DATABASE_URL='postgresql://<test-user>:<test-password>@127.0.0.1:5432/lumio_test_website'
pnpm test:website
```

`pnpm test:website` 依次运行 5 项会话安全单测、API 构建、后台构建和真实浏览器功能测试。测试专用服务使用 API 3431、后台 3432、官网 3433；自行创建和清理测试账号及记录，短信使用 mock，不发送真实短信。端口须空闲，测试结束关闭自身进程，不复用用户原有服务。

相关验证入口：

```sh
node --test tests/website/api-session.test.mjs
pnpm --filter @lumio/admin typecheck
node --test tests/deploy/company-website.test.mjs
pnpm test:integration
```

最后一条为项目完整 PostgreSQL／HTTP 集成套件，涉及对象存储和渲染器等已有依赖，应按 `docs/testing.md` 配置测试环境。只复现本模块真实 PostgreSQL／HTTP 测试时，在 API 已构建、专用测试库已执行迁移的前提下，从 `services/api` 目录运行：

```sh
node <<'NODE'
const { spawnSync } = require("node:child_process");
const { isolatedTestEnvironment } = require("./dist/testing/postgres.js");
const result = spawnSync(process.execPath, [
  "--test",
  "dist/website-publications/website-publication.dto.test.js",
  "dist/website-publications/website-publication.integration.test.js",
], { env: isolatedTestEnvironment(), stdio: "inherit" });
process.exit(result.status ?? 1);
NODE
```

该入口从显式 `TEST_DATABASE_URL` 构造隔离环境，清空外部服务凭据并使用 mock 短信。不能直接运行后看到 PostgreSQL 用例被跳过，就记为集成通过；报告须核对 0 跳过。

浏览器证据输出在 `test-results/website/` 和 `playwright-report/website/`。覆盖发布者提交、后台审核、公开访问、编辑重审、退回、商家筛选、撤回、匿名限制、并发、会话失效及响应式检查；测试报告以实际运行结果为准。

## 上线状态与运营

- 2026-11-04 已部署源码 `2dd1935`，API／Admin、27 项数据库迁移、Nginx 和官网静态版本 `20261104-2dd1935` 配套上线。具体验证和回退记录见 [上线验收记录](verification/2026-11-04-website-publications.md)。
- [公开目录](https://litewater.cn/directory.html)与[发布工作台](https://litewater.cn/studio.html)已开放；管理员在既有后台的“官网信息审核”入口维护。没有审核通过的信息时展示真实空态。
- 阿里云短信专用 RAM 最小权限及生产凭据已配置，正式登录发码请求受理成功；手机送达与本人登录以验收记录的最新确认结果为准，不将 mock 测试视为送达证明。
- 平台需持续审核真实发布内容、处理投诉。现阶段信息发布免费，不含收费阅读、支付或作品交易；功能上线不代表 ICP 经营许可证审批通过。
