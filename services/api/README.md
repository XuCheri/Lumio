# @lumio/api — 后端服务

NestJS + PostgreSQL(Prisma) + Redis + BullMQ + Meilisearch + S3。

模块(限界上下文):identity / catalog / gacha / order-ledger / delivery / social / watermark / risk。

- 扭蛋引擎:池版本不可变、按池锁防超卖、抽取事务、概率快照 + 种子摘要、统计学仿真测试。
- 账本制:Order / Payment / LedgerEntry(不可变) / Entitlement。
- 交付:签名短时 URL、变体 hash、隐形溯源盲水印嵌入。
- 契约:@nestjs/swagger 生成 OpenAPI → `packages/shared` 生成前端 client。

## 本地开发

```bash
pnpm infra:up                                   # 起 Postgres/Redis/MinIO(见 infra/docker)
cp services/api/.env.example services/api/.env
pnpm --filter @lumio/api prisma:migrate         # 首次:建表
pnpm --filter @lumio/api dev                    # 起服务 http://localhost:3001/api
```

- 健康检查:`GET /api/health`
- 接口文档(Swagger):`http://localhost:3001/api/docs`

## 当前进度(M0)

脚手架 + Prisma schema(全域模型)+ 健康检查 + Swagger 就位。
后续 M1 identity → M2 扭蛋引擎服务端 → M3 支付会员 → M4 社区 → M5 后台。
