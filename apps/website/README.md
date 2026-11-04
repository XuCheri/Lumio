# 光与水官网与信息发布平台

面向 `https://litewater.cn` 的原生 HTML/CSS/JavaScript 网站。由光栖水野（河北）文化传媒有限公司运营，提供真实画师/商家信息的草稿、提交、审核展示和撤回，并继续说明光与水 App 的筹备状态。

## 页面与设计

- `index.html`：创意画廊首页，品牌概念插画、真实公开信息、发布入口与 App 产品规划。
- `directory.html`：按类别、关键词筛选及分页的公开目录。
- `publication.html?id=<uuid>`：单条公开信息详情；未审核、撤回、下架信息显示不可公开状态。
- `studio.html`：复用光与水账号的密码/短信登录和短信注册，个人发布列表、草稿、编辑重审、提交及撤回。
- `about.html`、`support.html`、`privacy.html`、`terms.html`：主体说明、客服/投诉、账号与内容处理说明、发布服务规则。
- `404.html`：未知路径错误页，服务器必须返回 HTTP 404。
- `assets/api.js`：同源接口、会话存储、刷新及安全文本 DOM helpers。
- `assets/site.js`、`assets/studio.js`：公开浏览与账号/发布交互。
- `assets/*.svg`：光与水统一品牌概念插画，不代表发布者作品。页面及信息封面均明确标识，无虚构画师、商家或假数据。

用户选择“创意画廊：精致排版、大幅作品、克制动效”。已阅读 `awesome-design-skill` 的 Framer 规范，原始来源与中文、品牌及无障碍适配见根目录 `DESIGN.md`。不加载远程字体或第三方统计脚本。

## 接口与状态

所有请求走同源 `/api`，由 Nginx 转发至现有 API；没有接口硬编码服务器地址。网站静态文件无需构建，API 和后台需同步发布数据库迁移及功能。

公开：`GET /api/website/publications`、`GET /api/website/publications/:id`。

本人：JWT `GET/POST /api/website/me/publications`、`GET/PATCH /:id`、`POST /:id/submit`、`POST /:id/withdraw`。修改、提交、撤回携带 `revision`；冲突提示重新读取，避免覆盖后台审核结果。新建表单生成稳定 UUID，在创建请求失败后的原表单重试中复用，避免响应丢失时产生重复草稿。

- 草稿不会公开展示，提交后进入 `pending`；后台通过后 `published` 才可公开。
- 编辑已公开/待审核内容并保存会回到草稿，立即下架原公开内容/退出审核；用户操作前有明确确认提示。
- `reason` 显示审核意见。退回、撤回后可修改再提交。
- 画师/商家是信息类别，不代表身份认证或平台合作背书。
- `contactText` 纯文本公开，表单与规则明确告知，可留空。不会自动公开登录手机号。
- 当前信息发布免费，本站不提供收费阅读、充值、作品购买和在线交易。

## 会话与浏览器安全

访问令牌和刷新令牌仅存 `sessionStorage`，不使用 `localStorage`、URL 或 Cookie 保存凭据。401 时单飞刷新、轮换令牌；刷新失败清理会话并回到登录。退出清理本地并撤销刷新会话；每次登录/退出改变会话代次，刷新与请求重试绑定原代次，旧账号的异步请求既不能使用新账号令牌重放，也不能清除新登录。

账号和发布表单声明 `method="post"`，字段初始禁用，JavaScript 就绪后才启用；CSP 禁止原生表单导航，防止脚本失败时把凭据或草稿拼入 URL。保存和提交期间锁定整张表单，避免响应覆盖请求途中的新输入。

所有服务端/用户内容由 `textContent` 插入；不使用 `innerHTML`、内联脚本、内联样式或可执行富文本。联系方式仅纯文本展示。外部官网备案链接使用 `noopener noreferrer`。详情页与工作台 `noindex`；访问控制由 API 完成，robots 和 noindex 不是权限保障。

部署 CSP 需允许 `script-src 'self'` 和 `connect-src 'self'`，保留严格 `default-src 'none'`、`object-src 'none'`、`frame-ancestors 'none'`、`form-action 'none'`。发布器需要支持 JavaScript 文件，并继续排除 README、DESIGN 及内部文件。

## 验证

真实账号、API、管理后台与浏览器回归统一使用根目录 `playwright.website.config.ts` 和 `tests/website/`，以及 API 的 website-publication 集成测试。测试使用专用本地数据库，不向生产创建测试发布者、不触发真实短信。`node --test tests/website/api-session.test.mjs` 覆盖旧请求跨账号隔离、单飞刷新及失效清理。

局部静态视觉预览可使用：

```sh
python3 -m http.server 3435 --bind 127.0.0.1 --directory apps/website
```

该纯静态服务没有 API 代理，动态接口显示网络错误是预期；完整功能验证请运行项目提供的真实 API 测试主机。检查完成后停止自己启动的临时服务。

核对窄屏、平板、桌面横向溢出，键盘焦点、真实空态与网络失败、草稿不可公开、审核展示、编辑下架重审及撤回。`prefers-reduced-motion` 会禁用动效。

## 既有线上基础设施

2026-09-20 核实网站备案号为 **冀ICP备2026038084号-1**；根域及 www 已配置 HTTPS。既有发布/证书证据见 `docs/verification/2026-09-20-company-website-domain.md`。此处记录历史基础设施状态，不代表本次新功能已完成上线；本次验证与实际部署以新增验收记录为准。
