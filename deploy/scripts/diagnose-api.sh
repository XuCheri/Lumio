#!/usr/bin/env bash
# 只读诊断：原始日志留在服务器，仅输出固定错误类别，不输出日志正文或配置值。
set -euo pipefail

classify() {
  awk '
    /P1000/ { found["DATABASE_AUTH_FAILED"] = 1 }
    /P1001/ { found["DATABASE_UNREACHABLE"] = 1 }
    /P1002/ { found["DATABASE_TIMEOUT"] = 1 }
    /P1003/ { found["DATABASE_MISSING"] = 1 }
    /P1012/ { found["PRISMA_SCHEMA_INVALID"] = 1 }
    /P3005/ { found["DATABASE_NEEDS_BASELINE"] = 1 }
    /P3009/ { found["PREVIOUS_MIGRATION_FAILED"] = 1 }
    /P3018/ { found["MIGRATION_APPLY_FAILED"] = 1 }
    /Cannot find module|ERR_MODULE_NOT_FOUND/ { found["NODE_MODULE_MISSING"] = 1 }
    /JWT_ACCESS_SECRET.*必须|JWT_REFRESH_SECRET.*必须|OTP_SECRET.*必须|SMS_GATEWAY_TOKEN.*必须/ { found["SECRET_VALIDATION_FAILED"] = 1 }
    /CORS_ORIGINS.*必须|CORS_ORIGINS.*未配置|SMS_GATEWAY_URL.*未配置|SMS_GATEWAY_URL.*必须/ { found["URL_CONFIG_INVALID"] = 1 }
    /EADDRINUSE/ { found["PORT_IN_USE"] = 1 }
    /EACCES|Permission denied/ { found["PERMISSION_DENIED"] = 1 }
    /Nest application successfully started/ { found["NEST_STARTED"] = 1 }
    /API startup aborted/ { found["MIGRATION_RETRIES_EXHAUSTED"] = 1 }
    /Invalid URL/ { found["INVALID_URL"] = 1 }
    /LEGACY_PASSWORD_IDENTITIES_REQUIRE_REVIEW/ { found["LEGACY_PASSWORD_IDENTITIES_REQUIRE_REVIEW"] = 1 }
    END {
      count = 0
      for (code in found) { print code; count++ }
      if (count == 0) print "NO_CLASSIFIED_ERROR"
    }
  '
}

if [ "${1:-}" = "--classify-only" ]; then classify; exit; fi

compose=(docker compose --env-file .env -f infra/docker/docker-compose.prod.yml)
if ! cid="$("${compose[@]}" ps --all -q api 2>/dev/null)"; then
  echo COMPOSE_CONFIG_OR_ACCESS_FAILED; exit 1
fi
if [ -z "$cid" ]; then echo API_CONTAINER_MISSING; exit 1; fi
status="$(docker inspect -f '{{.State.Status}}' "$cid" 2>/dev/null)"
case "$status" in
  running) echo API_RUNNING ;;
  restarting) echo API_RESTARTING ;;
  exited) echo API_EXITED ;;
  *) echo API_OTHER_STATE ;;
esac
health="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}missing{{end}}' "$cid" 2>/dev/null)"
case "$health" in
  healthy) echo API_HEALTHY ;;
  unhealthy) echo API_UNHEALTHY ;;
  starting) echo API_HEALTH_STARTING ;;
  *) echo API_HEALTHCHECK_MISSING ;;
esac
"${compose[@]}" logs --no-color --tail 200 api 2>/dev/null | classify
