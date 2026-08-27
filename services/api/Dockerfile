# @lumio/api 生产镜像(monorepo)。构建 context = 仓库根:
#   docker build -f services/api/Dockerfile -t lumio-api .
# @lumio/api 的 prebuild 会先产出 @lumio/shared/dist，供 Node 在运行时复用共享契约。
FROM node:22-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && corepack enable

WORKDIR /repo
COPY . .

# 国内构建走 npmmirror 源,大幅提速(避免拉 npm 包超时/构建过久)
RUN pnpm config set registry https://registry.npmmirror.com

# 只装 api 及其依赖(排除 mobile/admin 的 RN/Next 依赖);postinstall 会自动 prisma generate
RUN pnpm install --frozen-lockfile --filter "@lumio/api..."
RUN pnpm --filter @lumio/api build

WORKDIR /repo/services/api
ENV NODE_ENV=production
ENV PORT=3001
EXPOSE 3001

# 启动前按提交的迁移历史升级数据库；带重试等待 Postgres 就绪。
CMD ["sh", "-c", "for i in 1 2 3 4 5 6 7 8 9 10; do pnpm exec prisma migrate deploy && break; echo 'waiting for db...'; sleep 3; done; node dist/main.js"]
