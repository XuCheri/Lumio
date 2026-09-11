# @lumio/api 生产镜像(monorepo)。构建 context = 仓库根:
#   docker build -f services/api/Dockerfile -t lumio-api .
# @lumio/api 的 prebuild 会先产出 @lumio/shared/dist，供 Node 在运行时复用共享契约。
FROM node:22-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && corepack enable

WORKDIR /repo
# 依赖层只随清单和 Prisma 模型变化；业务源码不再触发重复安装。
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json turbo.json ./
COPY patches ./patches
COPY services/api/package.json ./services/api/package.json
COPY packages/shared/package.json ./packages/shared/package.json
COPY services/api/prisma/schema.prisma ./services/api/prisma/schema.prisma

# 国内构建走 npmmirror 源,大幅提速(避免拉 npm 包超时/构建过久)
RUN pnpm config set registry https://registry.npmmirror.com

# 只装 api 及其依赖(排除 mobile/admin 的 RN/Next 依赖);postinstall 会自动 prisma generate
RUN pnpm install --frozen-lockfile --filter "@lumio/api..."
COPY . .
RUN pnpm --filter @lumio/api build

WORKDIR /repo/services/api
ENV NODE_ENV=production
ENV PORT=3001
EXPOSE 3001

# 迁移成功才启动 API；耗尽重试时失败退出，保留容器信号处理。
LABEL io.lumio.application="lumio" io.lumio.component="api"
ENTRYPOINT ["sh", "/repo/deploy/scripts/api-entrypoint.sh"]
CMD ["node", "dist/main.js"]
