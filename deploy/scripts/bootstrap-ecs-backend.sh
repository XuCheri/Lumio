#!/usr/bin/env bash
# 在 ECS(Ubuntu/Debian)上初始化后端运行环境:Docker + Compose 插件 + 部署目录 + .env。
# 用法:sudo bash deploy/scripts/bootstrap-ecs-backend.sh
set -euo pipefail

DEPLOY_PATH="${API_DEPLOY_PATH:-/opt/lumio}"

echo "==> 安装 Docker Engine + compose 插件(如已装则跳过)"
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh
fi
docker compose version >/dev/null 2>&1 || {
  apt-get update && apt-get install -y docker-compose-plugin
}

echo "==> 创建部署目录 $DEPLOY_PATH"
mkdir -p "$DEPLOY_PATH"

echo "==> 生成 .env(仅首次;已有键不覆盖)"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
API_DEPLOY_PATH="$DEPLOY_PATH" bash "$SCRIPT_DIR/ensure-prod-env.sh"

echo ""
echo "✅ 完成。后续:"
echo "  1) 在 GitHub 仓库配置 secrets:STAGING_HOST / STAGING_USER / STAGING_SSH_PRIVATE_KEY / STAGING_PORT / API_DEPLOY_PATH(=$DEPLOY_PATH)/ API_HEALTH_URL"
echo "  2) 推送到 main 触发 deploy-api,或手动 workflow_dispatch"
echo "  3) 配置 Nginx 反代(见 deploy/nginx/lumio-api.conf.example)+ HTTPS(备案域名下来后)"
echo "  4) 首次也可手动:"
echo "     cd $DEPLOY_PATH && set -a && . ./.env && set +a && docker compose --env-file .env -f infra/docker/docker-compose.prod.yml up -d --build --wait --wait-timeout 120"
echo "  5) $DEPLOY_PATH/.env 不会被 CI rsync 覆盖或删除；若曾被旧流水线清掉，重新跑本脚本即可(已存在则不覆盖)"
