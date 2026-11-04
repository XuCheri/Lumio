# 官网信息发布平台验收记录

日期：2026-11-04。范围：官网画师／商家信息发布、平台审核、公开展示、重审与撤回，以及创意画廊视觉改版。工作区：`/Users/yctl/Desktop/codework/Lumio-website-platform`，分支 `codex/website-publication-platform`。原 Lumio 工作区的搜索功能未提交改动不属于本次交付。

## 当前结论

**官网已部署上线，本地功能验证、官网专项 CI、部署检查与公网验收通过。** 本地 4 条浏览器用例的通过证据来自“完整运行中 3 条通过＋失败长流程单独补跑 1 条通过”；远端官网专项 job 则在一次运行中 4/4 通过。其他 CI 任务存在失败，不能称整条流水线通过；按用户最新范围，仅交付官网，不展开其他模块修复。

源码提交：[2dd1935](https://github.com/XuCheri/Lumio/commit/2dd1935eb4cbb77e258f9f4ce3b02d1b3388cd24)，已同步至远端同名分支。本次服务器执行版本为该提交；后续文档提交不改变运行版本。

## 实现范围

- 官网：真实公开目录／详情，复用用户账号的登录和发布工作台，草稿、提交、查看审核意见、编辑重审和撤回。
- 后台：`/website-publications` 的筛选、搜索、完整内容与最近 50 条事件，支持通过、退回和下架；viewer 只读。
- API／数据库：独立发布与事件模型，本人边界、后台会话／角色／Origin、版本冲突保护、公开字段白名单与作者注销后的隐藏。
- 安全：纯文本输出、标签页会话、跨账号异步请求隔离、刷新失败清会话、无脚本时表单禁用及 POST、保存期间锁定字段。
- 视觉：用户选定创意画廊方向，采用 `awesome-design-skill` Framer 规范；品牌概念图不冒充发布者作品，空目录不提供虚构内容。
- 部署准备：同源官网 API 白名单代理、CSP、原子发布器、独立浏览器测试入口和 CI 官网任务。

## 本地检查

| 检查           | 已验证结果与证据                                                                                                                                |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 本模块后端     | **8/8 通过，0 跳过**：2 个 DTO 顶层测试＋1 个 PostgreSQL／HTTP 父测试＋5 个子测试，按 node:test 父子计数；不代表 8 条独立业务流程               |
| API 定向回归   | **17/17 通过，0 跳过**，`/tmp/lumio-website-api-regression.log`；含环境、代理 IP、既有 OpenAPI 契约、本模块 2 项 DTO 和新增 OpenAPI schema 回归 |
| 会话安全       | **5/5 通过**，`node --test tests/website/api-session.test.mjs`；覆盖跨账号异步隔离、并发 401 单飞刷新、失效清理                                 |
| API 构建       | 通过，`/tmp/lumio-website-api-build.log`                                                                                                        |
| 后台构建与类型 | 构建包含 `/website-publications`，`/tmp/lumio-website-admin-build.log`；`pnpm --filter @lumio/admin typecheck` 通过                             |
| 官网发布器     | `python3 tests/deploy/test_company_website.py`，**7/7 通过**                                                                                    |
| 部署工作流配置 | `node --test --test-name-pattern='部署工作流' tests/deploy/config.test.mjs`，**1/1 通过、0 跳过**；这是本地配置检查                             |
| 补丁格式       | `git diff --check` 通过；最后补充部署记录后需再核对                                                                                             |

后端 8 项与 API 定向 17 项重叠 2 个 DTO 测试，不相加为独立覆盖量。`/tmp` 为本机本轮证据路径，不是永久归档；测试日志和文档均不得包含生产凭据。

## 浏览器验收

`playwright.website.config.ts` 使用真实 API、专用 PostgreSQL、后台与官网服务，短信为 mock，未发送生产短信，也未创建生产发布内容。

| 场景                                                                          | 最终证据                                                                                            |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| 后台退回重提、并发版本冲突、通过和下架、viewer 只读、纯文本展示               | `/tmp/lumio-website-e2e-verified.log` 通过                                                          |
| 匿名访问、未知信息 404、键盘入口、375／768／1440 布局、无 JavaScript 表单禁用 | 同上，通过                                                                                          |
| 真实刷新失败后清会话并返回登录                                                | 同上，通过                                                                                          |
| 发布者草稿、首次审核公开、修改取消公开、退回原因、重提、商家筛选、撤回和退出  | `/tmp/lumio-website-publisher-final.log`，单独补跑 **1/1 通过**；用例 2.3 分钟，含启动总计 2.9 分钟 |

长流程根据实际多角色操作耗时设置 180 秒整体预算，单步断言仍为 15 秒；后台闭环整体预算为 120 秒。已修复登录后列表加载期间新建按钮可点却无效的竞态，并验证保存期间锁定输入。测试选择器问题已修正。**本地结果是 3＋1 通过，不是同一次运行 4/4。**

本机已逐张查看桌面和手机完整页面截图，无横向溢出或明显截断。截图位于 `output/website-review/`；目录空态用于视觉检查，真实发布业务以上述浏览器用例为证据。

## GitHub Actions

运行：[41792646910](https://github.com/XuCheri/Lumio/actions/runs/41792646910)，对应提交 `2dd1935`。

- [Website publication · browser functional](https://github.com/XuCheri/Lumio/actions/runs/41792646910/job/126449378990)：成功，4 条浏览器用例在单次 CI 运行中全部通过。
- `iOS & Android · config and Hermes bundles`：已成功。
- `typecheck · lint · test`：Typecheck 和 Lint 通过；worker 的 `render.test` 中 7 项有 4 项真实出图失败，错误为 `renderer_failed`，底层原因尚未确定；API 测试被 Turbo 中止，不能记为通过。
- `Admin & Mobile · browser functional` 与 `PostgreSQL · HTTP integration`：对象存储 fixture 拉取锁定的 `minio/minio` 镜像返回 `pull access denied`，尚未进入相应测试。
- `Android APK · emulator functional`：`sdkmanager: command not found`，退出码 127，尚未启动模拟器测试。
- `Deployment guards`：最终成功；部署检查 **38/38**、API／Admin 原 Dockerfile 镜像构建、生产镜像浏览器回归 **1/1**、生产 Worker 容器验证 **7/7** 均通过。quality 中主机环境的出图失败不能直接等同于生产 Worker 容器失效。

失败分类依据为本轮 job 日志 `/tmp/lumio-ci-<jobId>.log`，不是额度耗尽；尚未定位的出图问题不归因于某个改动。官网专项成功不等于整个项目 CI 成功。完整本地 `test:deploy` 亦未全通过：`/tmp/lumio-website-deploy-tests.log` 中，真实 Docker 构建上下文检查因 Docker daemon 未运行失败，Expo 发布检查因隔离工作区缺少 `apps/mobile/dist` 失败。发布器及工作流配置的定向通过不能替代这些检查。

## 短信配置与部署状态

用户授权后，已创建 RAM 用户 `lumio-sms-prod`，关闭控制台登录，只绑定最小权限策略 `LumioSmsSendOnly`（Action：`dysms:SendSms`）。凭据已写入服务器受限配置，文件权限为 600，未进入 Git 或本文。**新版服务已启用阿里云短信配置。用户授权的一次真实登录短信已通过正式域名接口发出，HTTP 201、sent=true，未返回开发验证码；用户已确认手机收到短信；本人网页登录完成未另行验收。** 控制台模板 `SMS_512455337` 显示审核通过、正常，使用 code 变量和 5 分钟有效期；关联签名显示“可用－异常”，控制台该状态的具体原因尚未核实；本次 API 受理成功不等同于运营商送达回执。

| 项目                     | 当前状态                                                         |
| ------------------------ | ---------------------------------------------------------------- |
| Git 提交／推送           | `2dd1935` 已推送到 `codex/website-publication-platform`          |
| 服务器 API／Admin 与迁移 | `2dd1935` 已运行，迁移 27 项完成，API／Admin healthy             |
| 官网静态原子发布         | `20261104-2dd1935`，19 文件逐一摘要验证；旧版 `20260920-r5` 保留 |
| Nginx／CSP／API 隔离     | 3 个官网配置已安装、nginx -t／reload 通过；其他虚拟主机摘要未变  |
| 正式 HTTPS 与页面        | 本轮 18 项公网检查通过，Chrome 已确认新版首页实际显示            |
| 生产短信                 | 正式接口真实发送 1 次，用户已确认收到；本人网页登录未另行验收    |
| ICP 经营许可             | 本次功能实现不代表许可证审批通过                                 |

历史基础设施证据见[2026-09-20 域名与 HTTPS 验收](2026-09-20-company-website-domain.md)。本轮临时测试数据库、隧道、演练容器与网络已清理，OxideTerm 部署会话已退出；保留用户原有进程与数据。

## 生产 API／Admin 发布记录（2026-11-04 15:45，UTC+8）

本节为实际服务器结果；官网静态文件、Nginx 和公网页面由主执行者另行记录。发布源为 `2dd1935eb4cbb77e258f9f4ce3b02d1b3388cd24`，仅归档该提交的 API／Admin／shared／website／deploy／infra 及构建清单，排除历史原始图片、`output/`、本机依赖和私密配置。归档 SHA-256：`f9257291b8a260222c90a457d9a3dcf874efcd444ea77524b54695585f14897f`。

- **镜像构建**：服务器原 API Dockerfile 在 Debian apt 索引下载阶段持续无进展，仅取消本次构建。经核对 lockfile、workspace、API／Admin／shared 依赖清单及 patches 与旧版一致，改用固定旧 API 镜像 `sha256:19122dcdf61d9935e024dbaa06c5d2b603fa23b6c76984a5148520fccffcdc25` 的派生构建；清除旧 API／shared 源码、dist、Prisma schema／迁移及生成客户端，从该提交重新生成 Prisma Client 6.19.3 并编译。Admin 按原 Dockerfile 构建成功。原 Dockerfile 的完整 CI 构建证据见上文 `Deployment guards`。
- **隔离演练**：私有生产快照恢复到无公开端口、无外网的独立 internal 网络，使用 mock 短信与虚构密钥。5 项待迁移全部完成，迁移总数 22→27，schema diff 为空；候选 API 7 个路径、后台版本／18 个静态资源／API 代理／未登录保护通过；旧 API 在新 schema 上的 5 个既有路径通过。首轮就绪检查命中 PostgreSQL 初始化临时 Unix socket，恢复时报 socket 不存在；改为等待正式 TCP 实例后重跑通过，首次错误日志保留，未向生产写入。
- **正式发布**：重新生成生产备份后迁移，仅使用 `docker compose -p docker ... up -d --no-deps --no-build --wait api admin` 重建 API／Admin。两容器 healthy，revision 与目标提交一致，生产 27 个迁移完成；PG／Redis 容器 ID 不变，端口仍仅 `127.0.0.1:3001`、`127.0.0.1:3002`。API 7 个路径及后台版本、18 个静态资源、真实 API 代理验证通过。
- **运行配置**：短信 provider 为 `aliyun`，签名 `光栖水野河北文化传媒`，模板 `SMS_512455337`；两项访问密钥存在，security token 未设置；`ENABLE_SWAGGER=false`。本发布执行者未发送短信。项目没有 `AUTO_MIGRATE` 开关，entrypoint 始终执行幂等迁移，不能以不存在的开关跳过迁移。
- **资源与清理**：发布后磁盘剩余约 5.29 GiB，MemAvailable 约 2.47 GiB；演练创建的三个容器与 internal 网络已删除，本次 SSH／构建会话结束，本机临时上传包已删除。未停止用户原有服务，未全局清理 Docker。

| 镜像  | 已部署 image ID                                                           |
| ----- | ------------------------------------------------------------------------- |
| API   | `sha256:e272be64b1b511ee8b05cf81301d850fba02720266de55d1968f6dd1d6ce73a1` |
| Admin | `sha256:640e5a8c9951f352f70bb5c7c2b81239a12ae56f855194277739d7498e7535b5` |

发布目录：`/home/deploy/lumio-releases/2dd1935eb4cbb77e258f9f4ce3b02d1b3388cd24/`，包含不可变源码、`api-derived.Dockerfile`、`derived-build-evidence.txt`、镜像 override 和演练／切换脚本。私有备份与日志：`/home/deploy/lumio-private-backups/2dd1935eb4cbb77e258f9f4ce3b02d1b3388cd24/`（目录 700，备份 600）；`pre-migrate.dump` 为 144530 字节，含校验文件与目录清单。关键日志为 `build-api-derived.log`、`build-admin.log`、`rehearsal-restore.attempt1.log`、`rehearsal-migrations.log`、`rehearsal-schema-diff.log`、`rehearsal-candidate-smoke.log`、`rehearsal-admin-smoke.log`、`rehearsal-old-api-smoke.log`、`production-migrations.log`、`production-api-smoke.log`、`production-admin-smoke.log`；上述私有材料不上传官网或 Git。

回退点保留：`/home/deploy/lumio-releases/e684ec5d2d567c32881f34a503971b778feddfe9/`，使用其 `source/infra/docker/docker-compose.prod.yml` 与发布目录根部 `images.override.yml`、当前受限环境文件，仅重建 API／Admin。已验证旧镜像在新 schema 上启动和执行既有只读请求；阿里云配置传递与校验支持已按旧源码及 Compose 核对。服务回退保留新增表与数据，不自动用备份覆盖生产库。若静态官网已切换，需同步恢复其旧版页面和代理配置。

## 官网正式域名验收

- 入口：[首页](https://litewater.cn/)、[画师与商家目录](https://litewater.cn/directory.html)、[发布工作台](https://litewater.cn/studio.html)。后台审核使用原有受保护管理后台 `/website-publications`，未暴露到官网域名。
- 2026-11-04，静态发布器返回 `version=20261104-2dd1935`、`files=19`、`verified=true`；逐文件 HTTP 摘要一致，保留旧静态版本 `20260920-r5`。
- Nginx 仅替换 3 个官网配置；原配置备份在 `/var/backups/lumio-website-nginx/20261104-154546-656953`。前后 `nginx -t` 成功，已有 `_:80` server_name 重复提示未改变；其他虚拟主机文件摘要不变。
- 18 项公网检查通过：官网及 www 首页、目录、工作台、详情壳、3 个 JS 与 CSS 和提交内容逐字节一致；TLS 证书校验成功；CSP 包含 form-action none。公开目录返回真实空列表，私有发布和账号接口未登录 401，官网后台路由、未知 URL、隐藏文件为 404；HTTP 域名和旧 IP:3081 跳转正式 HTTPS。
- 原 IP:80 H5 首页摘要与部署前一致。测试记录在本机 `output/website-review/public-smoke.json`；Chrome 实际访问已显示新版首页、发布入口和真实空态。未创建虚构生产画师或商家内容。
- 正式短信只调用一次 `/api/auth/otp/send`，HTTP 201、sent=true、无 devCode；用户已明确确认“已收到短信”，未自动重发或读取验证码。生产账号登录后的完整发布审核闭环没有使用用户账号重演，其证据来自隔离真实数据库浏览器测试和远端 CI。
