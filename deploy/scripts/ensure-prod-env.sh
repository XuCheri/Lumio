#!/usr/bin/env bash
# 确保部署目录有 compose 所需的 .env。已有键不覆盖；缺的补上。
# 若 .env 丢失但 postgres 卷还在，从现有容器环境变量恢复 POSTGRES_PASSWORD。
# 用法: API_DEPLOY_PATH=/opt/lumio bash deploy/scripts/ensure-prod-env.sh
set -euo pipefail

DEPLOY_PATH="${API_DEPLOY_PATH:-${1:-/opt/lumio}}"
ENV_FILE="$DEPLOY_PATH/.env"

mkdir -p "$DEPLOY_PATH"

rand() { openssl rand -hex "$1"; }

password_from_container() {
  local cid="$1"
  docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$cid" \
    | awk -F= '$1=="POSTGRES_PASSWORD" { print substr($0, index($0, "=")+1); exit }'
}

# 从挂了 pgdata 卷的 postgres 容器里找回密码（不打印值）。
recover_postgres_password() {
  command -v docker >/dev/null 2>&1 || return 1
  local vol cid pass
  while read -r vol; do
    [ -n "$vol" ] || continue
    while read -r cid; do
      [ -n "$cid" ] || continue
      pass="$(password_from_container "$cid")"
      if [ -n "$pass" ]; then
        echo "$pass"
        echo "    从容器 $cid（卷 $vol）恢复 POSTGRES_PASSWORD" >&2
        return 0
      fi
    done < <(docker ps -aq --filter "volume=$vol" 2>/dev/null || true)
  done < <(docker volume ls -q 2>/dev/null | grep -E '(^|_)pgdata$' || true)

  while read -r cid; do
    [ -n "$cid" ] || continue
    pass="$(password_from_container "$cid")"
    if [ -n "$pass" ]; then
      echo "$pass"
      echo "    从 postgres 容器 $cid 恢复 POSTGRES_PASSWORD" >&2
      return 0
    fi
  done < <({
    docker ps -aq --filter label=com.docker.compose.service=postgres 2>/dev/null || true
    docker ps -aq --filter ancestor=postgres:16-alpine 2>/dev/null || true
  } | awk 'NF && !seen[$0]++')
  return 1
}

append_if_missing() {
  local key="$1"
  local value="$2"
  if [ -f "$ENV_FILE" ] && grep -qE "^${key}=" "$ENV_FILE"; then
    return 0
  fi
  printf '%s=%s\n' "$key" "$value" >> "$ENV_FILE"
  echo "    + $key"
}

postgres_password=""
if [ -f "$ENV_FILE" ] && grep -qE '^POSTGRES_PASSWORD=' "$ENV_FILE"; then
  postgres_password=""
else
  postgres_password="$(recover_postgres_password || true)"
  if [ -z "$postgres_password" ] && command -v docker >/dev/null 2>&1 \
    && docker volume ls -q 2>/dev/null | grep -qE '(^|_)pgdata$'; then
    echo "ERROR: $ENV_FILE 缺少 POSTGRES_PASSWORD，且无法从现有 postgres 容器恢复。"
    echo "数据卷:"
    docker volume ls | grep pgdata || true
    echo "容器:"
    docker ps -a --format '{{.ID}} {{.Names}} {{.Image}} {{.Status}}' || true
    echo "请把原来的 .env 放回 $ENV_FILE 后重试。"
    exit 1
  fi
  if [ -z "$postgres_password" ]; then
    postgres_password="$(rand 16)"
  fi
fi

created=0
if [ ! -f "$ENV_FILE" ]; then
  umask 077
  cat > "$ENV_FILE" <<'EOF'
# Lumio 后端生产环境变量(docker compose 读取)。请妥善保管,勿提交仓库。
EOF
  created=1
fi

append_if_missing POSTGRES_PASSWORD "$postgres_password"
append_if_missing JWT_ACCESS_SECRET "$(rand 32)"
append_if_missing JWT_REFRESH_SECRET "$(rand 32)"
append_if_missing OTP_SECRET "$(rand 32)"
append_if_missing SMS_GATEWAY_URL "https://sms-gateway.example.invalid/send"
append_if_missing SMS_GATEWAY_TOKEN "$(rand 32)"
append_if_missing CORS_ORIGINS "https://app.example.invalid"
append_if_missing ENABLE_SWAGGER "false"

chmod 600 "$ENV_FILE"

if [ "$created" -eq 1 ]; then
  echo "已生成 $ENV_FILE。短信网关与 CORS 请按实际域名改。"
else
  echo "$ENV_FILE 已存在；缺失的必填键已补齐。"
fi
