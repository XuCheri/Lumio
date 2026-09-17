# 光与水公司官网

官网源码在 `apps/website/`，为纯静态 HTML、CSS、SVG，无 npm 构建步骤、第三方脚本、统计 SDK、登录或在线表单。它介绍公司与筹备中的产品，不代表 App 已发布，也不替代 App 的正式隐私政策。对外只使用经确认的公司信息和工作邮箱。

核心页面为首页、公司介绍、用户支持、网站隐私说明和 404 页面。`README.md` 是源码说明，发布器不会复制。资源均使用根相对路径，所以必须在独立站点根目录部署，不可挂到现有 H5 的子路径。

当前视觉版本为 `20260918-r4`：深绿品牌首屏、三张原创海报、产品功能展示、合作角色、使用路径与原生折叠问答。共 12 个公开文件、95,076 字节；当前验收见[官网视觉改版记录](verification/2026-09-18-company-website-redesign.md)。

## 当前上线边界

2026-09-18 核对时网站备案仍在管局审核。官网已部署到服务器，随后按用户“开个端口访问”的要求新增独立公网 IP 预览：**<http://47.107.141.106:3081/>**。阿里云安全组仅新增 TCP `3081/3081`、IPv4 `0.0.0.0/0` 入方向规则；原 `127.0.0.1:3080` 保留供发布器本机验收，未开放 3080。

两处预览均带 `X-Robots-Tag: noindex, nofollow`。公网 3081 仅提供静态官网文件，允许 GET/HEAD，无 API 或后台代理。域名解析、备案编号、HTTPS 证书和正式 80/443 官网虚拟主机仍未启用，IP 预览可访问不代表正式域名上线或 Apple 组织审核完成。

已有 H5、API、管理后台和其他服务保留各自配置。本官网使用静态目录、回环验收和公网 IP 预览两个 Nginx 虚拟主机，不新增 Docker 镜像、容器或 Node 进程。

实际版本、验证结果和正式域名上线边界见[9/18 验收记录](verification/2026-09-18-company-website.md)。以下初始化命令用于理解和复现，已存在的配置不要重复覆盖。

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

通常直接访问公网 IP 预览即可。SSH 隧道仅用于内部诊断，无需为日常预览保持本机进程。

在本机运行（`SERVER_HOST` 替换为已核对的 SSH 主机或已有别名）：

```sh
ssh -N -L 127.0.0.1:13080:127.0.0.1:3080 deploy@SERVER_HOST
```

本机浏览器访问 `http://127.0.0.1:13080/`。核对桌面和手机宽度、全部页面链接、邮箱链接、文字与图片、控制台 CSP 错误，以及 `/not-a-page` 返回 404。验收结束关闭该 SSH 会话。不要将本机转发绑定为 `0.0.0.0`。

技术检查还包括：

- 确认 3080 仍仅监听服务器回环地址，3081 仅提供静态官网；域名 DNS 和原有公网站点未被覆盖。
- 核对 HTML、CSS、SVG 的 Content-Type 和安全响应头；页面没有第三方请求。
- 官网发布前后比较已有 H5/API/admin 服务的健康响应和 Nginx 配置摘要。
- 对已准备的正式模板只做审查；本轮不启用、不开 443、不配置证书。

## 公网 IP 预览配置与撤回

`deploy/nginx/lumio-website-ip-preview.conf.example` 已安装为 `/etc/nginx/conf.d/lumio-website-ip-preview.conf`，监听 `0.0.0.0:3081`，根目录仍为 `/var/www/lumio-website/current`。`current` 已指向对应版本的 `public/`，不能再追加 `/public`。

安装前确认端口空闲、同名配置不存在；执行 `nginx -t` 成功后再重载。实际生效的云安全组为 `sg-wz9ecjxf8a2ax012tnp6`，新增规则描述为 `Lumio static company website IP preview TCP 3081`。主机 firewalld 当时未运行，未调整原有主机防火墙。

如需撤回 IP 预览，删除这条 TCP 3081 云安全组规则，并移出本次新增的 Nginx 配置，再执行配置检查和重载；保留内部 3080、静态版本目录以及其他服务配置。关闭端口不需要删除官网文件。

## 备案批准后的公开步骤

1. 核实 `litewater.cn` 网站备案批准结果和真实备案号，填写页面 `<!-- ICP_RECORD -->` 位置，并添加主管部门查询链接。涉及公安备案等后续事项按主管部门实际要求办理，不编造编号。
2. 确认公司名称、产品状态、联系方式与网站隐私说明，再次发布和验收最终内容。
3. 为 `litewater.cn`、`www.litewater.cn` 配置核对过的 DNS；保留现有 MX/TXT 邮箱记录，不以整区导入覆盖已有解析。
4. 获取同时覆盖两个域名的有效 TLS 证书，安装到正式模板指定的 `/etc/nginx/ssl/litewater.cn/`，私钥仅 root 可读，并落实到期提醒/续期。没有证书时不能直接启用 HTTPS 模板。
5. 将 `deploy/nginx/lumio-website.conf.example` 安装为独立虚拟主机。先备份、`nginx -t`，再 reload；保留现有服务和回环 3080 预览站点。
6. 从公网检查两个域名的 HTTP → HTTPS、证书链与域名、主页和全部核心页面、404、安全响应头、手机显示。正式模板没有 `noindex` 响应头；不要误复制预览专用头。
7. 确认外部访问可用后才将官网 URL 用于 Apple 组织注册。官网的可访问性和内容仍由 Apple 独立审核，部署完成不等于开发者账号审核通过。

正式模板故意未启用 HSTS；先确认 HTTPS 和续期正常，再单独评估启用。证书、备案和 DNS 当前未就绪，应分别报告“公网 IP 预览可用”和“正式域名 HTTPS 尚未上线”。

## 发布器本地验证

```sh
python3 tests/deploy/test_company_website.py
```

测试在临时目录与本机随机端口运行，覆盖正常发布、历史保留、回滚、HTTP 摘要失败、首次失败、错误 404、来源安全检查和中断恢复。测试结束关闭 HTTP 服务并删除自己创建的临时文件。此测试不替代真实 Nginx 的 `nginx -t`、服务器端验证或浏览器验收。
