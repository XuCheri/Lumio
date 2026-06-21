# @lumio/api — 后端服务（占位）

NestJS + PostgreSQL(Prisma) + Redis + BullMQ + Meilisearch + S3。**Phase 2 起**实现。

模块（限界上下文）：identity / catalog / gacha / order-ledger / delivery / social / watermark / risk。

- 扭蛋引擎：池版本不可变、按池锁防超卖、抽取事务、概率快照 + 种子摘要、统计学仿真测试。
- 账本制：Order / Payment / LedgerEntry(不可变) / Entitlement。
- 交付：签名短时 URL、变体 hash、隐形溯源盲水印嵌入。
- 契约：@nestjs/swagger 生成 OpenAPI → `packages/shared` 生成前端 client。

本地依赖：`pnpm infra:up`（见 infra/docker）。
