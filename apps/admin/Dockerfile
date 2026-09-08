FROM node:22-slim AS builder
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm config set registry https://registry.npmmirror.com \
    && pnpm install --frozen-lockfile --filter "@lumio/admin..."
ARG API_ORIGIN=http://api:3001
ENV API_ORIGIN=$API_ORIGIN
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @lumio/shared build \
    && pnpm --filter @lumio/admin build \
    && mkdir -p apps/admin/public

FROM node:22-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3002
ENV HOSTNAME=0.0.0.0
ARG LUMIO_ADMIN_REVISION=local
ENV LUMIO_ADMIN_REVISION=$LUMIO_ADMIN_REVISION
COPY --from=builder --chown=node:node /repo/apps/admin/.next/standalone ./
COPY --from=builder --chown=node:node /repo/apps/admin/.next/static ./apps/admin/.next/static
COPY --from=builder --chown=node:node /repo/apps/admin/public ./apps/admin/public
COPY --chown=node:node deploy/scripts/verify-admin-deployment.mjs ./verify-admin-deployment.mjs
USER node
EXPOSE 3002
CMD ["node", "apps/admin/server.js"]
