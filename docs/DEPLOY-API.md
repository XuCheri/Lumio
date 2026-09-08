# API 部署说明

更新：2026-09-08。API／H5 自动部署及服务器备份恢复、旧库迁移已验证。新增管理后台部署链路见[后台部署](DEPLOY-ADMIN.md)，本轮状态见[验证记录](verification/2026-09-08-admin-deployment.md)。完整业务及正式双端仍待验收。发布门槛见[上线验收](pre-launch-checklist.md)。

## 1. 当前流程

[API workflow](../.github/workflows/deploy-api.yml)在 main／staging 推送且命中路径过滤，或手动触发时执行：先调用同一提交的完整 CI（类型／lint／单元、真实 PostgreSQL、后台浏览器、部署回归及生产镜像构建），通过后再构建；配置服务器后通过 SSH／rsync 同步仓库，运行环境补齐脚本，再构建启动 Compose。

- 生产 Compose 启动 Admin、API、PostgreSQL 和 Redis；当前 API 尚未使用 Redis。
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
| `API_HEALTH_URL` | 可选外部健康地址；服务器本机 `/api/health` 始终检查 |

旧文档列出的 `API_HOST`、`API_USER`、`API_SSH_PRIVATE_KEY` 和 `API_SSH_PORT` 不是当前使用的同名 secrets。workflow 中的 API_HOST／API_PORT 是从 STAGING secrets 派生的内部变量。

路径过滤覆盖 Admin、API、shared、生产 Compose、部署脚本、自身及 CI workflow、根 package／lockfile／workspace／TypeScript／Turbo 配置与 Docker 上下文规则。CI 与部署均检出 `github.sha`，部署 job 通过 `needs: checks` 等待所有检查，失败或取消时不部署。`codex/**` 分支推送只触发 CI，不自动部署。

## 3. 初始化与运行入口

[后端初始化脚本](../deploy/scripts/bootstrap-ecs-backend.sh)用于专门的服务器初始化；[环境补齐脚本](../deploy/scripts/ensure-prod-env.sh)保留已有键并补齐缺失项。它生成的短信和 CORS 默认值为占位，不能视为真实服务可用。

在已准备好部署目录、正确配置和数据库备份后，现有 Compose 的操作入口为：

```bash
cd /opt/lumio
set -a
. ./.env
set +a
export LUMIO_DEPLOY_REVISION=FULL_VERIFIED_GIT_SHA
docker compose --parallel 1 --env-file .env -f infra/docker/docker-compose.prod.yml up -d --build --wait --wait-timeout 120
```

配置细节以[环境校验](../services/api/src/config/env.ts)、[凭证分组](../services/api/src/config/credentials.ts)及[生产 Compose](../infra/docker/docker-compose.prod.yml)为准。保持服务器 env 文件权限受限，避免在日志或报告中输出值。

## 4. 已落地的前置保护

- Compose 显式传入支付、S3、第三方登录和后台 Origin；未开通的业务凭证保持空值，不生成假密钥。
- API 等待 PostgreSQL 健康；启动脚本最多重试 10 次迁移，全部失败则返回非零，不启动 API；成功后 `exec` 应用，直接接收停止信号。
- API healthcheck 探测 `/api/health`；部署使用 Compose `--wait`，容器只创建成功但未健康时不会被视为部署完成。
- `.dockerignore` 默认排除所有内容，再仅放行 API／shared 构建文件；源码目录中的 env、私钥和构建产物仍排除。测试通过真实 Docker 构建／导出验证。
- rsync 保留服务器 `.env*`、签名文件和私钥；不在应用部署中执行全局 `docker image prune`。
- 依赖只由显式 `pnpm install` 准备，CI 使用冻结锁文件。关闭 pnpm 11 任务开始前的隐式安装，避免 Turbo 并发任务重建依赖目录；不影响实际编译和测试检查。

本地运行 `pnpm test:deploy`，需要可用 Docker，覆盖迁移成功／重试／耗尽、参数及信号、配置传递、部署门禁、后台版本及资源、上下文隔离；本轮结果见后台部署验证记录。接口和浏览器回归使用专用数据库及独立测试凭证。

GitHub 同仓库复用 workflow 使用调用方的同一提交，详见[官方复用说明](https://docs.github.com/en/actions/how-tos/reuse-automations/reuse-workflows)。构建过滤与启动形式分别依据 [Docker 上下文](https://docs.docker.com/build/concepts/context/)和[ENTRYPOINT 文档](https://docs.docker.com/reference/dockerfile/#entrypoint)。

## 5. 仍需完成的发布验收

- 在目标服务器验证配置、HTTPS、应用健康、真实存储读写及发布回滚。
- 服务器已有备份恢复和旧库迁移证据；后续每次数据迁移仍需验证备份、兼容性及回滚方案。现有环境补齐脚本不是备份替代品。
- 完成支付、渲染、下载业务验收；健康检查通过只说明 API 及数据库探测可用。
- 上线前核对所有必选渠道材料和真机结果，不能把本轮部署脚本修复标成整个 T13 完成。

## 6. 对外访问

H5 初始化脚本已包含同源 `/api/` 代理。独立 API 域名可参考[Nginx API 示例](../deploy/nginx/lumio-api.conf.example)。域名、HTTPS、CORS 和实际来源应一致。

正式支付或对象交付需要完整业务实现、配置及实际联调。“商务状态 ready”只说明变量非空；待开发内容见[现状](project-status.md)。
