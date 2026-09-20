# 光与水公司官网

官网源码在 `apps/website/`，为纯静态 HTML、CSS、SVG，无 npm 构建步骤、第三方脚本、统计 SDK、登录或在线表单。它介绍公司与筹备中的产品，不代表 App 已发布，也不替代 App 的正式隐私政策。对外只使用经确认的公司信息和工作邮箱。

核心页面为首页、公司介绍、用户支持、网站隐私说明和 404 页面。`README.md` 是源码说明，发布器不会复制。资源均使用根相对路径，所以必须在独立站点根目录部署，不可挂到现有 H5 的子路径。

当前部署版本为 `20260920-r5`，沿用 `20260918-r4` 的深绿品牌首屏、三张原创海报、产品功能展示、合作角色、使用路径与原生折叠问答，并在五个页面页脚补充真实网站备案号及查询链接。共 12 个公开文件、96,181 字节；视觉设计见[官网视觉改版记录](verification/2026-09-18-company-website-redesign.md)，本次上线结果见[域名部署验收记录](verification/2026-09-20-company-website-domain.md)。

## 当前上线边界

2026-09-20 在阿里云已登录的“我的备案”页面核实：网站“光栖水野”、域名 `litewater.cn`、主体“光栖水野（河北）文化传媒有限公司”的网站备案号为 **冀ICP备2026038084号-1**，管局审核已通过。五个页面均已展示该编号并链接到 <https://beian.miit.gov.cn/>，随 `20260920-r5` 实际部署到 `/var/www/lumio-website/releases/20260920-r5/public`；发布器返回 `verified: true`、12 个文件。

根域 `@` 与 `www` 的 A 记录已指向 `47.107.141.106`，TTL 均为 600 秒，原 8 条邮箱记录保留。先通过独立临时 HTTP 官网和 HTTP-01 预检路径取得公网验证，再签发证书并替换为正式配置 `/etc/nginx/conf.d/lumio-website.conf`；`nginx -t` 与 reload 均成功。**<https://litewater.cn/>**、**<https://www.litewater.cn/>** 已通过不跳过证书校验的公网请求，均返回 200；`http://www.litewater.cn/about.html` 返回 301 至 `https://litewater.cn/about.html`。

最终公网检查确认：两域各 12 个公开文件 SHA-256 均与本机一致，TLS 验证结果为 0，OpenSSL 证书链验证为 `0 (ok)`；未知路径、`README.md`、`.env`、`manifest.json` 均为 404，两个 HTTP 首页均 301 至根域 HTTPS，两个域名的 challenge 预检均曾返回 200。检查后预检文件已移出 webroot，同 URL 现在返回 404，HTTP-01 location 继续保留供续期。Chrome 桌面及 iPhone 16 Pro Max 尺寸模拟（440×956）已检查页脚备案文字，无横向溢出；模拟检查不等同真机验收。

**HTTPS 已上线。** 用户已明确接受 Let's Encrypt 订户协议，`acme.sh 3.1.5` 已成功签发 ECC 256 证书，签发机构为 `Let's Encrypt YE2`，SAN 覆盖根域和 `www`。证书有效期为 **2026-09-20 01:00:01 UTC 至 2026-12-19 01:00:00 UTC**。证书目录 `/etc/nginx/ssl/litewater.cn/` 权限为 700，`fullchain.pem`、`privkey.pem` 均为 600，属主均为 root。

证书安装已持久化重载命令 `/usr/sbin/nginx -t && /usr/bin/systemctl reload nginx`；`crond` 为 active，cron 在服务器本地时区每日 03:11、09:11、15:11、21:11 执行客户端检查。手动执行 cron 正常返回 `Skipping`，当前下次续期计划为 `2026-11-18T08:47:40Z`，未来可能随 ARI 调整。**自动续期任务及安装/重载配置已完成，真实到期换证尚未发生**，不能把任务存在记为已经完成过自动续期。

实际 ECS 安全组 `sg-wz9ecjxf8a2ax012tnp6` 已有 2026-06-10 创建的 TCP 80/80、443/443 IPv4 全部来源规则，本次没有新增或修改安全组。Nginx 检查仍显示改动前已有的 `_` server_name 冲突警告，不应将成功检查记为零警告。部署前后的配置目录对比仅新增 `lumio-website.conf`，原 4 份配置逐字不变；原 IP 80 站点部署前后均为 200，Nginx 与 crond 均为 active。

公网 IP 预览 **<http://47.107.141.106:3081/>** 于 9/18 按用户要求开放，当时安全组仅新增 TCP `3081/3081`、IPv4 `0.0.0.0/0` 入方向规则。原 `127.0.0.1:3080` 保留供发布器本机验收，不对公网开放。两处预览均带 `X-Robots-Tag: noindex, nofollow`；3081 仅提供静态文件，允许 GET/HEAD，无 API 或后台代理。

官网继续使用独立静态目录及 Nginx 虚拟主机，不新增 Docker 镜像、容器或 Node 进程，不用官网配置覆盖已有 H5、API、管理后台或其他站点。HTTP 官网可用、HTTPS 上线和 Apple 组织审核是不同状态，不能相互替代。

历史预览部署见[9/18 验收记录](verification/2026-09-18-company-website.md)。以下初始化命令用于理解和复现，已存在的配置不要重复覆盖。

## 目录与发布保证

```text
/var/www/lumio-website/
  current -> releases/<version>/public
  releases/
    <version>/
      manifest.json       # 600 权限；位于公开根目录之外
      public/             # Nginx 实际提供的网站文件
  .publish.lock
  .pending.json           # 只在切换尚未确认时存在
```

目录由 `deploy` 用户管理；无需给该用户 sudo。发布器兼容 Python 3.6 及以上版本，只接受白名单静态文件，拒绝隐藏文件、private/tests 等目录、符号链接与路径穿越。源根目录的 `README.md` 是唯一跳过的文件，其余未知文件会使发布失败，避免悄悄公开资料。最多 256 个文件、总计 50 MiB。

每个版本先完整复制、校验摘要，再原子切换 `current`。随后通过本机 Nginx 检查所有公开文件的 HTTP 状态与 SHA-256，以及不存在的路径是否返回 404。失败会恢复上一版本；首次发布失败会移除 `current`。已产生的版本保留，以便检查和回滚。发布器从不清理历史版本或其他站点目录。

SIGTERM/Ctrl-C 会触发恢复；断电或 SIGKILL 后，下一次命令根据 `.pending.json` 恢复上一版本。原子链接保证切换时不会出现两版文件逐个覆盖的状态。若回退后的 HTTP 验证也失败，链接已恢复但日志保留，需修复 Nginx/端口后运行 `recover`。不要在发布进行时手动编辑 `current`、版本文件或日志。

## 一次性服务器初始化（root）

先把本仓库 `deploy/nginx/lumio-website-preview.conf.example` 上传到服务器 `/tmp/lumio-website-preview.conf`。由已登录的 root 会话执行，不能覆盖现有同名配置：

```sh
set -eu
install -d -o deploy -g deploy -m 0755 /var/www/lumio-website
install -d -o deploy -g deploy -m 0755 /var/www/lumio-website/releases
test ! -e /etc/nginx/conf.d/lumio-website-preview.conf
install -o root -g root -m 0644 /tmp/lumio-website-preview.conf /etc/nginx/conf.d/lumio-website-preview.conf
if nginx -t; then
  systemctl reload nginx
else
  rm /etc/nginx/conf.d/lumio-website-preview.conf
  exit 1
fi
ss -lnt | grep '127.0.0.1:3080'
```

若已有同名配置，应先核对差异和备份，不能直接运行上面的新建步骤。初始化时 `current` 尚不存在，返回 404 是正常情况；先使内网监听可用再发布首版。此配置依赖现有 Nginx 的 `mime.types`，实际服务器还需 `nginx -t` 和响应类型检查。

## 上传与发布（deploy）

为本次审核过的源码创建唯一上传目录，例如 `/home/deploy/company-website/20260918-r1/`。将 `apps/website/` 上传为该目录下的 `source/`，将发布脚本上传为该目录下的 `publish-website.py`。只上传官网目录，不上传整个项目、`.env`、授权书或账户记录。

```sh
python3 /home/deploy/company-website/20260918-r1/publish-website.py publish \
  --source /home/deploy/company-website/20260918-r1/source \
  --root /var/www/lumio-website \
  --version 20260918-r1
```

默认验证地址为 `http://127.0.0.1:3080`。`--base-url` 仅允许显式端口的 127.0.0.1 HTTP 地址；不使用环境代理，不允许跳转至外部地址。成功输出 `verified: true`、版本和文件数。版本不可覆盖，修改内容后必须使用新版本号。发布前记录源码提交或文件摘要，便于追溯。

复验与回滚：

```sh
python3 /home/deploy/company-website/20260918-r1/publish-website.py verify \
  --root /var/www/lumio-website
python3 /home/deploy/company-website/20260918-r1/publish-website.py rollback \
  --root /var/www/lumio-website --version PREVIOUS_VERSION
python3 /home/deploy/company-website/20260918-r1/publish-website.py recover \
  --root /var/www/lumio-website
```

回滚也会验证目标版本，并在验证失败时恢复回滚前的版本。首次版本失败后没有旧版可回退，需修复错误并用新版本号重新发布。

## SSH 预览与验收

通常直接访问上述 HTTPS 域名官网即可；公网 IP 预览也保留。SSH 隧道仅用于内部诊断，无需为日常预览保持本机进程。

在本机运行（`SERVER_HOST` 替换为已核对的 SSH 主机或已有别名）：

```sh
ssh -N -L 127.0.0.1:13080:127.0.0.1:3080 deploy@SERVER_HOST
```

本机浏览器访问 `http://127.0.0.1:13080/`。核对桌面和手机宽度、全部页面链接、邮箱链接、文字与图片、控制台 CSP 错误，以及 `/not-a-page` 返回 404。验收结束关闭该 SSH 会话。不要将本机转发绑定为 `0.0.0.0`。

技术检查还包括：

- 确认 3080 仍仅监听服务器回环地址，3081 仅提供静态官网；域名的网站 A 记录正确，原有邮箱解析和其他公网站点未被覆盖。
- 核对 HTML、CSS、SVG 的 Content-Type 和安全响应头；页面没有第三方请求。
- 官网发布前后比较已有 H5/API/admin 服务的健康响应和 Nginx 配置摘要。
- 正式 80/443 配置已启用，HTTPS 全部文件、隐藏路径及证书链已完成公网验证；原 IP 80 站点及配置目录保留结果、证书安装和续期重载设置分别记录，未来实际换证需再核实。

## 公网 IP 预览配置与撤回

`deploy/nginx/lumio-website-ip-preview.conf.example` 已安装为 `/etc/nginx/conf.d/lumio-website-ip-preview.conf`，监听 `0.0.0.0:3081`，根目录仍为 `/var/www/lumio-website/current`。`current` 已指向对应版本的 `public/`，不能再追加 `/public`。

安装前确认端口空闲、同名配置不存在；执行 `nginx -t` 成功后再重载。实际生效的云安全组为 `sg-wz9ecjxf8a2ax012tnp6`，新增规则描述为 `Lumio static company website IP preview TCP 3081`。主机 firewalld 当时未运行，未调整原有主机防火墙。

如需撤回 IP 预览，删除这条 TCP 3081 云安全组规则，并移出本次新增的 Nginx 配置，再执行配置检查和重载；保留内部 3080、静态版本目录以及其他服务配置。关闭端口不需要删除官网文件。

## 已完成步骤与后续验收

1. **已完成：** 核实网站备案号“冀ICP备2026038084号-1”，五页页脚均已展示真实编号及主管部门查询链接。涉及公安备案等后续事项按主管部门实际要求办理，不编造编号。
2. **已完成：** 发布 `20260920-r5`，公司名称、产品筹备状态、联系方式与网站隐私说明保持原有内容；发布器完成 12 个公开文件的 HTTP 状态、摘要及缺失路径 404 验证。
3. **已完成：** `litewater.cn`、`www.litewater.cn` 两条 A 记录已生效，TTL 600 秒，原 8 条邮箱记录保留；临时 HTTP 官网及独立 ACME 验证路径公网可访问。
4. **已完成：** 用户接受 Let's Encrypt 订户协议后签发双域 ECC 256 证书，安装到 `/etc/nginx/ssl/litewater.cn/`，文件权限 600、目录权限 700。客户端 cron 与证书安装后的 Nginx 配置检查/重载命令已持久化，手动 cron 检查正常；真实自动到期换证仍待未来发生后核实。
5. **已完成：** 用 `deploy/nginx/lumio-website.conf.example` 替换临时 HTTP 虚拟主机，安装为 `/etc/nginx/conf.d/lumio-website.conf`；`nginx -t` 及 reload 成功，保留原回环 3080 与公网 3081。
6. **已完成：** 两域 HTTP → HTTPS、证书链、12 个文件摘要、未知路径及私有文件 404、HTTP-01 预检均已通过公网检查；Chrome 桌面和手机尺寸模拟的页脚文字正常且无溢出。正式模板没有预览专用的 `noindex` 响应头；手机模拟不等同真机验收。
7. 确认外部访问可用后才将官网 URL 用于 Apple 组织注册。官网的可访问性和内容仍由 Apple 独立审核，部署完成不等于开发者账号审核通过。

正式模板故意未启用 HSTS；先确认 HTTPS 和续期正常，再单独评估启用。当前备案、DNS、证书和正式域名 HTTPS 已完成；自动续期配置完成与真实换证成功、浏览器验收和外部账号审核仍需分别记录。

ACME HTTP-01 使用独立 webroot `/var/lib/lumio-website-acme`，客户端在其 `.well-known/acme-challenge/` 下写入 token，不使用官网发布目录，也不要通过 standalone 模式占用现有 80 端口。首签期间的临时 HTTP 虚拟主机已通过公网预检；正式模板继续保留 `location ^~ /.well-known/acme-challenge/`，其余 HTTP 请求才重定向 HTTPS。`acme.sh 3.1.5`、cron、证书安装路径和配置检查/重载钩子均已配置；当前有效证书已核实，真实自动到期换证尚未发生。

## 发布器本地验证

```sh
python3 tests/deploy/test_company_website.py
```

测试在临时目录与本机随机端口运行，覆盖正常发布、历史保留、回滚、HTTP 摘要失败、首次失败、错误 404、来源安全检查和中断恢复。测试结束关闭 HTTP 服务并删除自己创建的临时文件。此测试不替代真实 Nginx 的 `nginx -t`、服务器端验证或浏览器验收。
