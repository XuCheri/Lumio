# API 部署说明

更新：2026-09-07，依据当前 workflow、Dockerfile 与 Compose 静态核对；本轮未连接服务器执行部署。发布门槛见[上线验收](pre-launch-checklist.md)。

## 1. 当前流程

[API workflow](../.github/workflows/deploy-api.yml)在 main／staging 推送且命中路径过滤，或手动触发时执行：安装依赖、类型检查、测试、构建；配置服务器后通过 SSH／rsync 同步仓库，运行环境补齐脚本，再构建启动 Compose。

- 生产 Compose 启动 API、PostgreSQL 和 Redis；当前 API 尚未使用 Redis。
- API 绑定服务器回环地址 3001，由 Nginx 转发对外。
- API 镜像构建已包含 shared 构建，不需要再按旧文档另补共享 JS 产物。
- 自动部署未执行 seed；正式内容需要管理入口或受控初始化。

## 2. 实际使用的 GitHub Secrets

| Secret | 用途 |
| --- | --- |
| `STAGING_HOST` | SSH 服务器；为空时构建后跳过部署 |
| `STAGING_USER` | SSH 用户 |
| `STAGING_SSH_PRIVATE_KEY` | 部署私钥，由 workflow 使用，不提交代码 |
| `STAGING_PORT` | SSH 端口，默认 22 |
| `API_DEPLOY_PATH` | API 部署目录，默认 `/opt/lumio` |
| `API_HEALTH_URL` | 可选健康地址；未配置时不会运行该步骤 |

旧文档列出的 `API_HOST`、`API_USER`、`API_SSH_PRIVATE_KEY` 和 `API_SSH_PORT` 不是当前使用的同名 secrets。workflow 中的 API_HOST／API_PORT 是从 STAGING secrets 派生的内部变量。

路径过滤当前覆盖 API、shared、生产 Compose、部署脚本及自身 workflow。根 package／lockfile 变更不在过滤中，T13 需复核发布触发条件。

## 3. 初始化与运行入口

[后端初始化脚本](../deploy/scripts/bootstrap-ecs-backend.sh)用于专门的服务器初始化；[环境补齐脚本](../deploy/scripts/ensure-prod-env.sh)保留已有键并补齐缺失项。它生成的短信和 CORS 默认值为占位，不能视为真实服务可用。

在已准备好部署目录、正确配置和数据库备份后，现有 Compose 的操作入口为：

```bash
cd /opt/lumio
set -a
. ./.env
set +a
docker compose --env-file .env -f infra/docker/docker-compose.prod.yml up -d --build
```

配置细节以[环境校验](../services/api/src/config/env.ts)、[凭证分组](../services/api/src/config/credentials.ts)及[生产 Compose](../infra/docker/docker-compose.prod.yml)为准。保持服务器 env 文件权限受限，避免在日志或报告中输出值。

## 4. 发布前必须修复和验证

这些是已发现的工程缺口，归属 T13；上方命令不构成已验证的完整发布方案。

- Compose 当前只显式注入数据库、鉴权、短信、CORS 等配置，未传入支付／S3 变量；`--env-file` 不会自动把所有值放进容器。需完成映射或受控 env_file 配置再实际验证。
- Dockerfile 的迁移重试耗尽后仍会启动服务；应在迁移最终失败时退出并报告。
- Dockerfile 使用 `COPY . .`，仓库当前缺少 dockerignore；要排除本地 env、无关构建目录及资源，避免凭证进入镜像层。
- rsync 已排除 `.env`／`.env.local`，但构建上下文和其他配置文件的处理仍需核对；环境补齐不代替备份。
- API／H5 部署 workflow 与统一 CI 独立；当前部署只跑类型和默认测试，没有真实数据库／功能测试门禁依赖。
- 需要在隔离环境验证完整迁移、回滚与恢复；健康检查只证明 API 的数据库探测结果，不证明支付、渲染或下载闭环。

## 5. 对外访问

H5 初始化脚本已包含同源 `/api/` 代理。独立 API 域名可参考[Nginx API 示例](../deploy/nginx/lumio-api.conf.example)。域名、HTTPS、CORS 和实际来源应一致。

正式支付或对象交付需要完整业务实现、配置及实际联调。“商务状态 ready”只说明变量非空；待开发内容见[现状](project-status.md)。
