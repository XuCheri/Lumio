# 光与水 / 黑潮 — 原创扭蛋社交 APP

原创头像 **扭蛋 + 社交 + 防盗** 垂直平台。对标萌物番，差异化在：扭蛋为核心、**情侣/闺蜜绑定社交**、**隐形水印溯源**。一套代码上 iOS / Android / H5。

## Monorepo
```
apps/mobile      Expo + RN + RN Web（买家 + 画师台）  ← Phase 0 已搭骨架
apps/admin       Next.js + Ant Design Pro（管理后台）  ← Phase 5
services/api     NestJS 后端                          ← Phase 2 起
services/worker  BullMQ 异步任务                        ← Phase 4 起
packages/shared  领域类型 + zod schema + mock + (未来)API client
infra/           docker-compose、nginx、EAS
docs/            PRD / 架构 / 竞品 / 路线图
```

## 快速开始（H5 先行）
```bash
pnpm install
pnpm --filter @lumio/mobile web    # 浏览器打开移动端 H5
```

## 质量门禁
```bash
pnpm typecheck   # 全仓 tsc
pnpm test        # 含 shared 的领域/mock 校验
pnpm lint
```

## 本地后端依赖（Phase 2+）
```bash
pnpm infra:up    # Postgres + Redis + Meilisearch + MinIO
```

## 文档
- 方案/路线图：`docs/`（PRD、架构、竞品覆盖、roadmap）
- 当前进度：**Phase 0 地基** —— monorepo + 设计系统 + 领域模型 + mock + 四 Tab H5 骨架。

## 状态
Phase 0：可点击的 H5 骨架（mock 数据）。后端、支付、盲水印、社交绑定、后台按 `docs/roadmap.md` 推进。
