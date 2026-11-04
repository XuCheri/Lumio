# 光与水官网与信息发布平台

更新：2026-11-04。本文描述本轮源码与发布方法；是否已上线以及实际验证结果，以[本轮验收记录](verification/2026-11-04-website-publications.md)为准。9 月的静态官网上线记录不代表本轮新增功能已部署。

## 功能与页面

官网仍由 `apps/website/` 的 HTML、CSS、JavaScript 静态文件提供，通过同源 `/api` 接入现有 NestJS API 和 PostgreSQL。它已从公司与 App 规划展示页扩展为画师、商家信息发布平台；前端文件无需 npm 构建，不需要新增常驻官网 Node 服务。

| 页面                           | 内容                                                              |
| ------------------------------ | ----------------------------------------------------------------- |
| `/`                            | 创意画廊首页、品牌概念插画、真实公开信息、发布入口及 App 产品规划 |
| `/directory.html`              | 画师／商家类别、关键词搜索、分页的公开信息目录                    |
| `/publication.html?id=<uuid>`  | 单条已审核公开信息；未公开、撤回、下架与不存在的信息不返回正文    |
| `/studio.html`                 | 账号登录／注册、我的发布、保存草稿、提交审核、修改重审、撤回      |
| `/about.html`、`/support.html` | 主体介绍、客服、合作及投诉联系方式                                |
| `/privacy.html`、`/terms.html` | 当前官网账号、内容处理说明及发布规则                              |
| `/404.html`                    | 错误页；不存在的 URL 仍须返回 HTTP 404                            |

视觉按用户选定的“创意画廊”方向，采用 `awesome-design-skill` 的 Framer 规范并适配中文和光与水品牌，来源与调整见根目录 `DESIGN.md`。三张既有 SVG 仅为品牌概念插画，不能称为已入驻画师作品。空目录如实显示空态，不填充虚构发布者。页面继续明确 App 正在筹备，当前官网不提供收费阅读、充值、购买或交易。

## 架构与权限

- `services/api/src/website-publications/`：公开列表、本人发布、后台审核接口及校验、事务、审核审计。
- Prisma 的 `WebsitePublication` 与 `WebsitePublicationEvent`：内容、版本、状态及不可变版本事件；迁移为 `20261104000000_website_publications`。
- `apps/admin/src/components/WebsitePublications.tsx`：后台 `/website-publications`，owner 审核，viewer 只读。沿用后台 Cookie、角色和写请求 Origin 校验。
- `apps/website/assets/api.js`：同源 API、JWT 会话与刷新、纯文本 DOM 辅助函数；`site.js`、`studio.js` 分别负责公开浏览与发布工作台。
- 新信息不自动创建或绑定现有 `Artist`／`Merchant` 运营资料。“画师／商家”仅为发布类别，不授予后台权限，也不代表认证或签约。

草稿、待审、退回、撤回内容不公开；本人可查看，授权平台人员可审核和管理。只有 `published` 且发布者账号未注销的信息进入公开接口。已公开内容一旦保存修改，立即转为草稿并停止公开，重新提交审核后才能再次展示。修改、提交、撤回和审核都校验 `revision`，旧页面不能覆盖新版本。

操作、接口与测试步骤见[官网信息发布操作说明](website-publications.md)。

## 隐私与浏览器安全

公开字段为发布者填写的名称、标题、摘要、正文、城市、主题和联系说明；不会自动公开登录手机号、账号 ID 或审核意见。联系说明可留空，填写前明确告知会公开。详情和列表使用 `textContent`，不执行用户 HTML，不加载任意外部图片或脚本。

用户令牌仅保存在标签页 `sessionStorage`，不进入 URL、`localStorage` 或 Cookie；刷新失败清除会话，旧账号的异步请求不能使用新账号凭据重放。后台继续使用其原有 HttpOnly Cookie。工作台及详情页 `noindex` 仅控制索引，权限始终由 API 校验。

表单使用 POST，字段默认禁用，JavaScript 就绪后才启用；保存期间锁定输入，避免响应覆盖新输入。CSP 允许本站脚本、样式、图片和同源 API，禁止原生表单导航及嵌入页面。隐私和发布规则已经按新增账号／表单功能更新，旧“本站没有账号和在线表单”的说明不再适用。

## 发布方法

本功能涉及 **API、数据库迁移、后台、官网文件和 Nginx**，不能只更新静态页面。

1. 从本轮已验证提交准备发布源码，保留服务器 `.env`、密钥和原有站点，不把其他工作区未提交内容同步上去。
2. 核对服务器容量、数据库备份和当前镜像／Nginx 配置；按[现有 API 部署说明](deployment-recovery.md)构建 API 与 Admin。API 入口执行新增迁移；先确认 API 健康和后台新路由可用。
3. 审查并更新 `deploy/nginx/lumio-website.conf.example` 对应正式配置及回环预览配置。官网只代理 `/api/website/` 与明确列出的用户认证接口；其他 `/api/` 路径返回 404，不将后台接口代理到官网。保留已有 ACME 验证目录、证书和其他虚拟主机。
4. CSP 的 `connect-src` 为 `'self'`；保留 `form-action 'none'`。Nginx 配置检查通过后才能重载。
5. 使用 `deploy/scripts/publish-website.py` 将 `apps/website/` 原子发布至 `/var/www/lumio-website/releases/<version>/public`，切换 `current`，通过 `http://127.0.0.1:3080` 校验每个文件及不存在路径的 404。
6. 从公网核对 HTTPS、公开接口、匿名写入拒绝、后台入口隔离、响应头、静态文件摘要与实际页面。正式账号验证码还须单独验证，不能用测试环境 mock 短信的结果代替。

服务器发布示例，路径中的 `<version>` 必须换成本次唯一版本号；源码和脚本先上传到非公开目录：

```sh
python3 /home/deploy/company-website/<version>/publish-website.py publish \
  --source /home/deploy/company-website/<version>/source \
  --root /var/www/lumio-website \
  --version <version>
python3 /home/deploy/company-website/<version>/publish-website.py verify \
  --root /var/www/lumio-website
```

发布器拒绝隐藏文件、私有目录、符号链接和越界路径；源目录 README 被明确跳过，内部文档与凭据不能放进公开目录。脚本支持 `.js`，完整摘要验证失败会恢复前一静态版本。API／后台或 Nginx 回退需使用对应镜像和已备份配置；新增表结构不应因回退页面而删除。

现有自动部署工作流仅在 `main`／`staging` 的匹配变更上触发；推送 `codex/**` 分支不等于已经部署。官网静态文件仍须走上述独立发布器。本轮 CI 的官网浏览器任务已加入配置，远端是否实际运行和通过须查看运行记录。

## 历史证据

- [2026-09-18 官网首次部署](verification/2026-09-18-company-website.md)
- [2026-09-18 视觉改版](verification/2026-09-18-company-website-redesign.md)
- [2026-09-20 备案域名与 HTTPS 验收](verification/2026-09-20-company-website-domain.md)

9 月核实的主体是光栖水野（河北）文化传媒有限公司，域名 `litewater.cn`，备案网站名称“光栖水野”，编号 **冀ICP备2026038084号-1**。当时使用 `/var/www/lumio-website/current`、回环 3080 及 IP 3081 预览，根域和 www 已签发 HTTPS 证书。证书续期任务存在不等于未来自动续期已实测；这些信息是历史证据，部署本轮功能前仍需现场核实。
