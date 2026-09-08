# H5 预发部署说明

更新：2026-09-08，依据[H5 workflow](../.github/workflows/deploy-web.yml)和[初始化脚本](../deploy/scripts/bootstrap-ecs-frontend.sh)核对。已确认历史流水线执行过服务器上传；新版本的实际部署结果以对应提交的 Actions 运行为准。

## 1. 当前流程

main／staging 推送命中 App、shared、根依赖／构建配置或 workflow 路径后，先等待同一提交的完整 CI，通过后执行安装和 Expo Web 静态导出，产物为 `apps/mobile/dist`。workflow 会上传构建 artifact；配置服务器时通过 SSH／rsync 将校验压缩包上传到部署用户的私有暂存目录，再由 Python 发布器安装指纹资源、逐个替换页面并验证 Nginx 响应；失败恢复旧页面。详见[容量保护与恢复](deployment-recovery.md)。

构建产物新增 `deploy-version.txt`，内容为提交 SHA。上传后必须通过服务器本机 Nginx 读到相同 SHA，并成功打开 `/profile/edit`；缺少可选外部 URL 时也不会跳过。

构建默认设置 `EXPO_PUBLIC_API_BASE=/api`；仓库变量可覆盖。该设置在构建时写入前端，修改后需重新构建。原生 App 的 API 地址需独立配置。

## 2. Secrets 与变量

| 名称 | 用途 |
| --- | --- |
| `STAGING_HOST` | 服务器地址；为空则跳过部署 |
| `STAGING_USER` | SSH 用户 |
| `STAGING_SSH_PRIVATE_KEY` | 部署私钥 |
| `STAGING_PORT` | 端口，默认 22 |
| `STAGING_DEPLOY_PATH` | 静态目录，默认 `/var/www/lumio-mobile` |
| `STAGING_WEB_URL` | 可选外部访问检查；不影响必跑的服务器本机版本和深链检查 |
| 仓库变量 `EXPO_PUBLIC_API_BASE` | 覆盖构建时 API 地址，默认 `/api` |

## 3. 初始化和代理

专用服务器首次初始化可使用 `deploy/scripts/bootstrap-ecs-frontend.sh`。脚本会安装 Nginx／rsync、创建部署用户和目录、写配置及占位首页。它会覆盖目标 Nginx 配置和首页，已有站点不要把它当日常部署脚本重复执行。

脚本生成的配置包含 `/api/` 到本机 API 的反向代理，因此同源模式需要 API 同时可用。独立的[H5 Nginx 示例](../deploy/nginx/lumio-mobile.conf.example)目前没有这段代理，不能直接覆盖脚本生成配置后仍假定 API 可用。T13 应统一模板。

API 已有独立部署 workflow，见[API 部署](DEPLOY-API.md)，无需沿用旧说明重新创建。

## 4. 本地构建检查

在依赖完整的仓库根执行：

```bash
EXPO_PUBLIC_API_BASE=/api pnpm --filter @lumio/mobile build
```

检查静态路由、深链和资源；需要联调时由带同源 API 代理的环境托管，或构建时使用可访问的绝对 API 地址。未设置地址的本地构建会启用模拟业务分支，不等价于预发验收。

## 5. 尚需完成的发布工作

- 根依赖／lockfile／workspace 等触发及同提交完整 CI 门禁已补齐；远端运行证据按本轮发布记录更新。
- 静态资源原子发布或可恢复回滚、HTTPS 及访问配置需要实测。
- 页面 200 不代表账号、抽取、水印购买和导出可用；隔离环境运行[功能自动化](testing.md)，生产部署后仅执行只读冒烟。
