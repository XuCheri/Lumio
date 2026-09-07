#!/usr/bin/env bash
# 仅用于已核对为最早初始化版本、无迁移历史的旧库；不清库、不打印日志正文。
set -euo pipefail
umask 077
bundle="${1:?known-schema bundle required}"
mode="${2:-check}"
case "$mode" in check|apply) ;; *) echo INVALID_RECOVERY_MODE; exit 1;; esac
compose=(docker compose --env-file .env -f infra/docker/docker-compose.prod.yml)
log_file="$(mktemp)"
trap 'rm -f "$log_file"' EXIT

run() {
  local stage="$1"; shift
  if ! "$@" >"$log_file" 2>&1; then
    echo "$stage"
    bash "$bundle/diagnose-api.sh" --classify-only <"$log_file"
    exit 1
  fi
}

run INITIAL_SCHEMA_NOT_VERIFIED "${compose[@]}" run --rm --no-deps -T \
  -v "$bundle/initial.prisma:/tmp/initial.prisma:ro" --entrypoint pnpm api \
  exec prisma migrate diff --from-schema-datasource prisma/schema.prisma \
  --to-schema-datamodel /tmp/initial.prisma --exit-code
echo INITIAL_SCHEMA_VERIFIED

if ! has_history="$("${compose[@]}" exec -T postgres psql -XAtq -U lumio -d lumio \
  -c "SELECT to_regclass('public._prisma_migrations') IS NOT NULL" 2>/dev/null)"; then
  echo MIGRATION_HISTORY_CHECK_FAILED; exit 1
fi
case "$has_history" in
  t)
    if ! count="$("${compose[@]}" exec -T postgres psql -XAtq -U lumio -d lumio \
      -c 'SELECT count(*) FROM "_prisma_migrations"' 2>/dev/null)"; then
      echo MIGRATION_HISTORY_CHECK_FAILED; exit 1
    fi
    if [ "$count" != 0 ]; then echo MIGRATION_HISTORY_ALREADY_PRESENT; exit 1; fi ;;
  f) ;;
  *) echo MIGRATION_HISTORY_CHECK_FAILED; exit 1 ;;
esac
echo EMPTY_MIGRATION_HISTORY_VERIFIED
if [ "$mode" = check ]; then exit; fi

# 备份放在 SSH 用户家目录，避开部署目录的 rsync --delete。
backup_dir="${LUMIO_BASELINE_BACKUP_DIR:-$HOME/lumio-backups}"
mkdir -p "$backup_dir"
backup_file="$backup_dir/before-prisma-baseline-$(date -u +%Y%m%dT%H%M%SZ).dump"
if ! "${compose[@]}" exec -T postgres pg_dump -U lumio -d lumio -Fc >"$backup_file" 2>"$log_file"; then
  echo BACKUP_FAILED; exit 1
fi
if [ ! -s "$backup_file" ]; then echo BACKUP_EMPTY; exit 1; fi
run BACKUP_ARCHIVE_INVALID "${compose[@]}" exec -T postgres pg_restore --list <"$backup_file"
echo SERVER_BACKUP_VERIFIED

run API_STOP_FAILED "${compose[@]}" stop api
run BASELINE_RECORD_FAILED "${compose[@]}" run --rm --no-deps -T --entrypoint pnpm api \
  exec prisma migrate resolve --applied 20260818000000_init
echo INITIAL_BASELINE_RECORDED
run FORWARD_MIGRATION_FAILED "${compose[@]}" run --rm --no-deps -T --entrypoint pnpm api \
  exec prisma migrate deploy
run FINAL_SCHEMA_DIFF "${compose[@]}" run --rm --no-deps -T --entrypoint pnpm api \
  exec prisma migrate diff --from-schema-datasource prisma/schema.prisma \
  --to-schema-datamodel prisma/schema.prisma --exit-code
echo ALL_MIGRATIONS_AND_SCHEMA_VERIFIED
run API_HEALTH_FAILED "${compose[@]}" up -d --no-build --wait --wait-timeout 120 api
echo API_RECOVERED_HEALTHY
