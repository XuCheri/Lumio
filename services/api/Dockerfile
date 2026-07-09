# @lumio/api 生产镜像(monorepo)。构建 context = 仓库根:
#   docker build -f services/api/Dockerfile -t lumio-api .
# 注:api 目前不在运行时 import @lumio/shared;等 M2 起 import 后,
#     shared 需加构建产物(dist)或改 api 打包,否则 node 无法直接 require shared 的 TS 源。
FROM node:22-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && corepack enable

WORKDIR /repo
COPY . .

# 只装 api 及其依赖(排除 mobile/admin 的 RN/Next 依赖);postinstall 会自动 prisma generate
RUN pnpm install --frozen-lockfile --filter "@lumio/api..."
RUN pnpm --filter @lumio/api build

WORKDIR /repo/services/api
ENV NODE_ENV=production
ENV PORT=3001
EXPOSE 3001

# 启动前跑数据库迁移(幂等),再起服务
CMD ["sh", "-c", "pnpm exec prisma migrate deploy && node dist/main.js"]
