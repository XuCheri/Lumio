# 后端部署(services/api → 阿里云 ECS)

Docker Compose 部署:api + postgres + redis。CI(`deploy-api.yml`)在推 main 时构建校验,配了服务器 secret 才自动部署(否则优雅跳过,不报红)。

> ⚠️ 这套是**起点版**,需在真实 ECS 上首跑调试(Docker/DB 无法在开发机外预验证)。

## 一次性:服务器初始化
```bash
# ECS(Ubuntu/Debian)上:
sudo bash deploy/scripts/bootstrap-ecs-backend.sh   # 装 Docker + 生成 /opt/lumio/.env(随机密码)
```

## 一次性:GitHub 仓库 Secrets
| Secret | 说明 |
|---|---|
| `API_HOST` | ECS 公网 IP / 域名 |
| `API_USER` | SSH 用户(如 root / ubuntu) |
| `API_SSH_PRIVATE_KEY` | 部署私钥(公钥加到服务器 authorized_keys) |
| `API_SSH_PORT` | SSH 端口(默认 22) |
| `API_DEPLOY_PATH` | 部署目录(默认 /opt/lumio) |
| `API_HEALTH_URL` | 健康检查 URL,如 `http://<IP>/api/health` 或域名 |

配好后:推 main(改动 `services/api/**`)或手动 `workflow_dispatch` 即部署。

## 部署做了什么
1. CI 构建 + typecheck + test。
2. rsync 仓库到服务器 `API_DEPLOY_PATH`(排除 node_modules/.git/dist/**以及服务器上的 `.env`**，避免 `--delete` 清掉密钥)。
3. 服务器上跑 `ensure-prod-env.sh`（没有 `.env` 就生成；已有键不覆盖），再 `docker compose --env-file .env -f infra/docker/docker-compose.prod.yml up -d --build`:
   - 构建 api 镜像(`services/api/Dockerfile`)
   - 起 postgres/redis
   - api 容器启动前跑 `prisma migrate deploy`(幂等),再 `node dist/main.js`
4. 轮询 `API_HEALTH_URL` 确认起来。

## 对外访问
- api 只绑 `127.0.0.1:3001`,由 **Nginx 反代**对外(`deploy/nginx/lumio-api.conf.example`)。
- 备案域名 + 证书就绪后启用 HTTPS(微信/QQ 授权回调、App 都要求 https)。

## 手动部署(不走 CI)
```bash
cd /opt/lumio
set -a && . ./.env && set +a
docker compose --env-file .env -f infra/docker/docker-compose.prod.yml up -d --build
docker compose --env-file .env -f infra/docker/docker-compose.prod.yml logs -f api
```

## 已知后续
- 等 api 运行时 import `@lumio/shared` 时(M2 起用 zod/抽卡引擎),shared 需产出 JS 构建物或改 api 打包,否则容器内 node 无法 require shared 的 TS 源。
- 生产 DB 现随 compose 起在同机;上量后可换阿里云 RDS(改 `DATABASE_URL` 即可)。
