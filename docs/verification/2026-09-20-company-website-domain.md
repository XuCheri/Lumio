# 公司官网域名部署验收

日期：2026-09-20（北京时间）。范围：独立静态公司官网的备案信息、域名解析、HTTP 虚拟主机及 HTTPS 部署，不发布 App、API 或管理后台业务代码。

## 当前结论

**备案号、DNS、证书和正式域名 HTTPS 已上线并完成本次官网验收。** 两个域名各 12 个 HTTPS 文件摘要均与本机一致，证书链校验、HTTP 重定向、404 和 HTTP-01 预检通过；Chrome 桌面及手机尺寸模拟的页脚显示正常。自动续期任务及安装/重载配置已完成，真实自动到期换证尚未发生；手机模拟不等同真机验收。

## 已完成及证据

1. **备案核实：** 本次已登录的阿里云“我的备案”页面显示网站“光栖水野”、域名 `litewater.cn`、主体“光栖水野（河北）文化传媒有限公司”，网站备案号为 **冀ICP备2026038084号-1**，订单 `2035835862200` 管局审核通过。未将主体编号或申请单号代替网站备案号。
2. **页面及发布：** 首页、公司介绍、支持、隐私说明和 404 五页均增加备案编号与 <https://beian.miit.gov.cn/> 链接。实际发布版本 `20260920-r5` 位于 `/var/www/lumio-website/releases/20260920-r5/public`；发布器返回 `verified: true`、`files: 12`。12 个公开文件共 96,181 字节；发布器通过回环 Nginx 校验每个文件 HTTP 状态、长度及 SHA-256，并检查不存在的路径返回 404。
3. **域名解析：** 新增根域 `@` 和 `www` 两条 A 记录，均指向 `47.107.141.106`，TTL 600 秒，已生效；原 8 条邮箱相关记录保留。
4. **HTTP 预检：** 先安装独立临时 HTTP 官网配置，`nginx -t` 通过；两个 HTTP 域名以及 HTTP-01 预检 URL 均从公网验证可访问。该临时配置使用 `/var/www/lumio-website/current`，仅提供官网静态文件，未添加 API/Admin 代理。
5. **ACME 验证路径：** `location ^~ /.well-known/acme-challenge/` 使用独立 webroot `/var/lib/lumio-website-acme`，与官网原子发布目录分离。首签期间临时 HTTP 配置保留安全响应头和 404 处理，不重定向当时尚未可用的 HTTPS，也不发送 CSP 的 `upgrade-insecure-requests` 指令。正式配置继续保留同一 HTTP-01 路径。
6. **证书签发及安装：** 从官方源安装 `acme.sh 3.1.5`；用户明确接受 Let's Encrypt 订户协议后成功签发 ECC 256 证书，issuer 为 `Let's Encrypt YE2`，SAN 为 `litewater.cn`、`www.litewater.cn`。`notBefore` 为 2026-09-20 01:00:01 UTC，`notAfter` 为 2026-12-19 01:00:00 UTC。证书安装在 `/etc/nginx/ssl/litewater.cn/`，目录权限 700，`fullchain.pem`、`privkey.pem` 权限均为 600，属主均为 root。
7. **正式 HTTPS 配置：** 模板已安装为 `/etc/nginx/conf.d/lumio-website.conf`；`nginx -t` 和 reload 成功。改动前已有的 `_` server_name 冲突警告仍保留，不将此次检查表述为零警告。
8. **公网 HTTPS：** 对 <https://litewater.cn/>、<https://www.litewater.cn/> 使用未跳过证书校验的 curl 请求，均返回 200；两域各 12 个公开文件 SHA-256 与本机源码全部一致，所有请求 `ssl_verify_result` 为 0，OpenSSL 链验证为 `0 (ok)`。两个 HTTP 首页均 301 至 `https://litewater.cn/`；`http://www.litewater.cn/about.html` 返回 301，Location 为 `https://litewater.cn/about.html`。两个域名的 challenge 预检 URL 均曾返回 200，预检文件清理后同 URL 返回 404。
9. **安全组：** 实际 ECS 安全组为 `sg-wz9ecjxf8a2ax012tnp6`，原有 2026-06-10 创建的 TCP 80/80、443/443 IPv4 全部来源入方向规则。本次没有新增或修改安全组规则。
10. **续期准备：** `acme.sh --install-cert` 已持久化重载命令 `/usr/sbin/nginx -t && /usr/bin/systemctl reload nginx`；`crond` 为 active。服务器 cron 已启用，按服务器本地时区运行，完整计划如下。手动执行 cron 正常返回 `Skipping`，当前 `Next renewal time` 为 `2026-11-18T08:47:40Z`，后续可能由 ARI 调整。真实自动到期换证尚未发生，不能将首次签发、手动未到期检查或 cron 存在记为自动续期实测成功。

```cron
11 3,9,15,21 * * * /root/.acme.sh/acme.sh --cron --home /root/.acme.sh > /dev/null
```

服务器最终核对还包括：

- `diff -qr /root/lumio-website-backup-20260920/conf.d /etc/nginx/conf.d` 仅输出新增 `lumio-website.conf`，原 4 份配置逐字不变。
- 原 IP 80 站点部署前后均为 HTTP 200。
- 再次执行发布器 `verify --root /var/www/lumio-website`，返回 `version: 20260920-r5`、`files: 12`、`verified: true`。
- `stat` 核实证书目录为 root/700，两份 PEM 为 root/600；80、443、3081 为公网监听，3080 仍仅监听 `127.0.0.1`。
- Nginx 与 crond 均为 active。
- 最终权威 DNS 检查确认两条网站 A 记录和 TTL 600 秒正确，原 8 条邮箱记录与改动前一致。

公网路径检查中，不存在的路径、`/README.md`、`/.env` 和 `/manifest.json` 均返回 404。直接请求 `/404.html` 返回 200 是预期结果：它本身是存在的公开文件；真正不存在的请求仍须保留 404 状态。

Chrome 已正常加载根域官网，桌面首屏及页脚、iPhone 16 Pro Max 尺寸模拟（440×956）的页脚备案文字显示正常，无横向溢出。初次出现的 `ERR_CONNECTION_CLOSED` 随后恢复，本次未改变用户代理。DevTools 中发现既有扩展的 content script 警告，以及扩展 `content.css.map`、`sidebar.css.map` 的 CSP 连接阻断；这些来自浏览器扩展，不归因于官网源码，也不据此声称官网新增了第三方脚本。

预检完成后，token 文件已从 ACME webroot 移至 `/root/lumio-website-backup-20260920/lumio-preflight.txt`，公网同 URL 再次检查为 404；正式 HTTP-01 location 保留供续期。已退出本次 OxideTerm 终端并关闭 SFTP 标签；本机没有本次任务遗留的临时服务。

原回环 3080 发布器验收入口和公网 IP 3081 预览保留。本次没有新增官网 Docker 镜像、容器或常驻 Node 服务。临时 HTTP 配置与正式 80/443 配置应在同一虚拟主机位置替换，不能同时安装造成同域名冲突。

## 上传包

本次上传包为 `lumio-website-20260920-r5.zip`，大小 **35,982 字节**，SHA-256：

```text
a165ca751f45c5a083c770cb831e3c397497677952a064da4d5f62c23bd979f0
```

包内为 `source/` 下 12 个官网公开文件、`publish-website.py`、`lumio-website.conf` 和 `temporary-http.conf`，共 15 个文件。未包含 README、内部资料或凭据。打包时 ZIP 完整性、逐文件回读与源码摘要比对通过。

## 本地验证命令与结果

备案号页面更新前，执行已有官网发布器及 H5 路由测试：

```sh
node --test tests/deploy/company-website.test.mjs tests/deploy/h5-route-templates.test.mjs
```

退出码 0，Node **7/7** 通过：官网发布器 wrapper 1 项，H5 路由模板及安装器 6 项。官网 wrapper 内调用 `python3 -B tests/deploy/test_company_website.py`，包含 **7 个 Python unittest 用例**；不要将 Node 7 项与 Python 7 项混记成同一测试集。

五页补齐真实备案号后，重新执行：

```sh
node --test tests/deploy/company-website.test.mjs
```

退出码 0，Node wrapper **1/1** 通过，其内部 **7 个 Python 用例**通过，覆盖发布成功、历史回退、HTTP 失败恢复、首次失败、来源限制、404 与中断恢复、严格 umask 等发布器行为。该测试运行自己的临时 HTTP 服务，结束后自动关闭并清理临时目录。

格式与补丁检查：

```sh
./node_modules/.bin/prettier --check apps/website/index.html apps/website/about.html apps/website/support.html apps/website/privacy.html apps/website/404.html apps/website/assets/site.css
git diff --check -- apps/website/index.html apps/website/about.html apps/website/support.html apps/website/privacy.html apps/website/404.html apps/website/assets/site.css deploy/nginx/lumio-website.conf.example
```

均退出 0。另用只读 Python HTMLParser 核对五页：备案号及官方查询链接各出现一次，无残留 ICP 占位；全部本地资源、链接与锚点检查无问题。

本机没有可用的 Nginx，Docker daemon 未运行，未安装或启动额外环境。上述本地测试不等于真实 Nginx 的 challenge 路由验证。实际服务器 `nginx -t`、HTTP/challenge 预检及公网 HTTPS 结果已单独记录在前文；未将本地静态审查声称为服务器运行测试。

## 验收边界

| 项目                         | 当前记录                                                                                         |
| ---------------------------- | ------------------------------------------------------------------------------------------------ |
| 官网 HTTP/HTTPS 与文件完整性 | 两域 HTTPS 12 文件摘要、TLS/证书链、HTTP 重定向、未知及私有路径 404、challenge 预检均通过        |
| 原有站点与业务服务           | 原 IP 80 站点部署前后均 200，原 4 份 Nginx 配置逐字不变；本次记录未包含单独的 API/Admin 业务回归 |
| 桌面与手机显示               | Chrome 桌面及 440×956 手机尺寸模拟已验收；未做真机验收                                           |
| 未来自动到期换证             | 尚未发生；任务、安装/重载配置及手动未到期检查已核实                                              |

本次官网已上线并完成上述范围的验收。真实自动换证、真机验收、App/API/Admin 业务回归和 Apple 组织审核仍须按各自证据记录，不能由官网上线结果代替。
