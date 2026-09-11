# Build from the repository root. Browser dependencies are pinned by pnpm-lock.yaml.
FROM node:22-bookworm-slim
# Bootstrap the CA store from signed Debian packages, then verify HTTPS for the
# large Chromium dependencies too (plain HTTP downloads are unreliable on some networks).
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && sed -i 's|http://deb.debian.org|https://deb.debian.org|g' /etc/apt/sources.list.d/debian.sources \
    && rm -rf /var/lib/apt/lists/*
RUN corepack enable
WORKDIR /repo
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/lumio-browsers
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY patches ./patches
COPY packages/shared/package.json ./packages/shared/package.json
COPY services/worker/package.json ./services/worker/package.json
RUN pnpm install --frozen-lockfile --filter "@lumio/worker..." \
    && pnpm --filter @lumio/worker exec playwright install --with-deps chromium \
    && apt-get update && apt-get install -y --no-install-recommends fonts-noto-cjk \
    && rm -rf /var/lib/apt/lists/* \
    && chmod -R a+rX /opt/lumio-browsers
COPY packages/shared ./packages/shared
COPY services/worker ./services/worker
RUN pnpm --filter @lumio/worker build
ENV NODE_ENV=production
WORKDIR /repo/services/worker
USER node
LABEL io.lumio.application="lumio" io.lumio.component="watermark-worker"
CMD ["node", "dist/main.js"]
