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

# 国内构建走 npmmirror 源,大幅提速(避免拉 npm 包超时/构建过久)
RUN pnpm config set registry https://registry.npmmirror.com

# 只装 api 及其依赖(排除 mobile/admin 的 RN/Next 依赖);postinstall 会自动 prisma generate
RUN pnpm install --frozen-lockfile --filter "@lumio/api..."
RUN pnpm --filter @lumio/api build

WORKDIR /repo/services/api
ENV NODE_ENV=production
ENV PORT=3001
EXPOSE 3001

# 启动前建表再起服务。
# 现用 `prisma db push`(直接按 schema 建/同步表,无需迁移文件)——首次部署即可用;
# 带重试等 Postgres 就绪。生成并提交迁移文件后,改回 `prisma migrate deploy`(有版本历史,生产更稳)。
CMD ["sh", "-c", "for i in 1 2 3 4 5 6 7 8 9 10; do pnpm exec prisma db push --skip-generate && break; echo 'waiting for db...'; sleep 3; done; node dist/main.js"]
