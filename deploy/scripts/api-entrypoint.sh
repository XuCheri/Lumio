#!/bin/sh
set -eu

# 迁移失败时不允许新版本 API 启动；重试只用于等待数据库就绪。
attempt=1
until pnpm exec prisma migrate deploy; do
  if [ "$attempt" -ge 10 ]; then
    echo "Database migration failed after 10 attempts; API startup aborted." >&2
    exit 1
  fi
  echo "Waiting for database migration ($attempt/10)..." >&2
  attempt=$((attempt + 1))
  sleep 3
done

# 用 API 进程替换 shell，使容器停止信号直接送达应用。
exec "$@"
