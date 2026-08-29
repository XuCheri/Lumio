#!/usr/bin/env bash
# 确保部署目录有 compose 所需的 .env。已有键不覆盖；缺的补上。
# 用法: API_DEPLOY_PATH=/opt/lumio bash deploy/scripts/ensure-prod-env.sh
set -euo pipefail

DEPLOY_PATH="${API_DEPLOY_PATH:-${1:-/opt/lumio}}"
ENV_FILE="$DEPLOY_PATH/.env"

mkdir -p "$DEPLOY_PATH"

has_pgdata=0
if command -v docker >/dev/null 2>&1; then
  if docker volume ls -q 2>/dev/null | grep -q 'pgdata'; then
    has_pgdata=1
  fi
fi

if [ ! -f "$ENV_FILE" ] && [ "$has_pgdata" -eq 1 ]; then
  echo "ERROR: $ENV_FILE 不存在，但已有 postgres 数据卷。不能自动生成 POSTGRES_PASSWORD，否则连不上已有库。"
  echo "请把原来的 .env 放回 $ENV_FILE 后重试。"
  exit 1
fi

rand() { openssl rand -hex "$1"; }

append_if_missing() {
  local key="$1"
  local value="$2"
  if [ -f "$ENV_FILE" ] && grep -qE "^${key}=" "$ENV_FILE"; then
    return 0
  fi
  printf '%s=%s\n' "$key" "$value" >> "$ENV_FILE"
  echo "    + $key"
}

created=0
if [ ! -f "$ENV_FILE" ]; then
  umask 077
  cat > "$ENV_FILE" <<'EOF'
# Lumio 后端生产环境变量(docker compose 读取)。请妥善保管,勿提交仓库。
EOF
  created=1
fi

append_if_missing POSTGRES_PASSWORD "$(rand 16)"
append_if_missing JWT_ACCESS_SECRET "$(rand 32)"
append_if_missing JWT_REFRESH_SECRET "$(rand 32)"
append_if_missing OTP_SECRET "$(rand 32)"
append_if_missing SMS_GATEWAY_URL "https://sms-gateway.example.invalid/send"
append_if_missing SMS_GATEWAY_TOKEN "$(rand 32)"
append_if_missing CORS_ORIGINS "https://app.example.invalid"
append_if_missing ENABLE_SWAGGER "false"

chmod 600 "$ENV_FILE"

if [ "$created" -eq 1 ]; then
  echo "已生成 $ENV_FILE（随机密钥）。短信网关与 CORS 请按实际域名改。"
else
  echo "$ENV_FILE 已存在；缺失的必填键已补齐。"
fi
