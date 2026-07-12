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

echo "==> 生成 .env(仅首次;已存在则不覆盖)"
ENV_FILE="$DEPLOY_PATH/.env"
if [ ! -f "$ENV_FILE" ]; then
  POSTGRES_PASSWORD="$(openssl rand -hex 16)"
  JWT_SECRET="$(openssl rand -hex 32)"
  cat > "$ENV_FILE" <<EOF
# Lumio 后端生产环境变量(docker compose 读取)。请妥善保管,勿提交仓库。
POSTGRES_PASSWORD=$POSTGRES_PASSWORD
JWT_SECRET=$JWT_SECRET
EOF
  chmod 600 "$ENV_FILE"
  echo "    已生成随机密码写入 $ENV_FILE"
else
  echo "    $ENV_FILE 已存在,跳过"
fi

echo ""
echo "✅ 完成。后续:"
echo "  1) 在 GitHub 仓库配置 secrets:API_HOST / API_USER / API_SSH_PRIVATE_KEY / API_SSH_PORT / API_DEPLOY_PATH(=$DEPLOY_PATH)/ API_HEALTH_URL"
echo "  2) 推送到 main 触发 deploy-api,或手动 workflow_dispatch"
echo "  3) 配置 Nginx 反代(见 deploy/nginx/lumio-api.conf.example)+ HTTPS(备案域名下来后)"
echo "  4) 首次也可手动:cd $DEPLOY_PATH && docker compose -f infra/docker/docker-compose.prod.yml up -d --build"
