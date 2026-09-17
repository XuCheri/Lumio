# 公司官网开发与内部部署验收

日期：2026-09-18（北京时间）。范围：独立公司官网，不发布或修改 App、API、管理后台代码。

## 已完成

- `apps/website/` 提供首页、公司介绍、联系支持、网站隐私说明和自定义 404，共 10 个公开文件，60,129 字节。全部为本地静态资源，无第三方脚本、表单、账号或支付功能。
- 公司中英文名称和工作邮箱与已确认资料一致，明确说明光与水 App 正在开发筹备。未公开个人证件、银行资料、手机号、详细办公地址或申请编号。
- 服务器发布版本 `20260918-r3`，目录 `/var/www/lumio-website/current` 指向对应 release 的 `public/`。本地源码与全部线上文件 SHA-256 一致。
- 仅新增 `127.0.0.1:3080` 的 Nginx 内部预览；配置校验及重载成功。通过仅绑定本机的 SSH 隧道验收，响应带 `noindex, nofollow`。
- 未新增 Docker 镜像、容器、数据库或常驻 Node 服务。原 H5、其他站点 Nginx 配置摘要不变；API 数据库健康和管理后台健康响应均正常。

## 验证

- 发布器 7 项行为测试在本机和服务器 Python 3.6.8 均通过：正常发布、历史回退、HTTP 内容失败回滚、首次失败、严格 umask、来源限制、错误 404 与中断恢复。入口 `node --test tests/deploy/company-website.test.mjs`，也由既有 `pnpm test:deploy` 收集。
- 发布器对全部 10 个文件执行真实 Nginx HTTP 状态和内容摘要验证；不存在路径为 404。
- 额外确认 `/README.md`、`/manifest.json`、`/.pending.json` 均返回 404，CSS/SVG 返回正确类型。
- 内置浏览器检查最终服务器版本：5 个页面分别在 320、390、1280 像素宽度加载完成后验证，共 15 项均无横向溢出、无缺失图片；检查支持页导航、隐私页和自定义 404 返回首页。
- 修正首页装饰图导致的横向溢出、旋转卡片被裁剪，以及窄屏标题字号。桌面和手机实际截图复核完成；正常页面未发现 CSP 错误。
- HTML 导航、资源与锚点完整性审核通过；Prettier 和 `git diff --check` 通过。

本轮不运行完整 App / API 回归，不将官网验收算作移动端或交易链路验收。详细部署、文件摘要及 HTTP 结果位于忽略提交的 `out/verification/company-website-2026-09-18/`。

## 尚未公开上线

9/18 登录阿里云实查：公司网站首次备案仍为“管局审核”，暂无已完成订单。DNS 现有 8 条均为邮箱相关配置，根域名和 `www` 没有网站记录，未修改这些记录。

因此，本轮未启用 `litewater.cn` 公网 HTTP/HTTPS。内部预览不满足 Apple 对公开运行官网的要求；备案通过后补真实备案号、配置网站解析、申请并安装证书，再启用正式虚拟主机并做公网 HTTPS 验收。步骤见[官网部署说明](../company-website.md)。

依据：[阿里云备案期间访问说明](https://help.aliyun.com/zh/icp-filing/the-influence-of-the-record-during-the-site-visit)、[Apple 组织注册要求](https://developer.apple.com/cn/help/account/membership/program-enrollment/)。
