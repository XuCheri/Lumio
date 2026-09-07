# @lumio/api

NestJS 11 + Express + Prisma 6 + PostgreSQL。当前运行模块包括 auth、catalog、gacha、wallet、assets、membership、bond、commerce、storage 和 health。

已具备账号和扭蛋主链路；支付、交付仍有关键缺口，后台独立身份、角色、看板和账号查询已实现；商家／画师独立模型、流程交易及运营业务管理 API 尚待建设。完整证据见[开发现状](../../docs/project-status.md)。Redis、BullMQ、Meilisearch 不在当前 API 依赖中。

## 本地初始化

在仓库根执行，使用专门的本地开发数据库：

```bash
pnpm install --frozen-lockfile
pnpm infra:up
```

首次启动前，把 `services/api/.env.example` 复制成同目录 `.env` 并核对开发配置；已有文件时保留原配置。对空白开发库执行提交的迁移：

```bash
pnpm --filter @lumio/api prisma:deploy
pnpm --filter @lumio/api prisma:seed
pnpm --filter @lumio/api dev
```

seed 用于演示目录数据，不是生产运营入口，也不要对已有正式交易的库当日常初始化重复运行。服务默认监听 3001，统一前缀 `/api`。

- 健康检查：`GET /api/health`，检查数据库连接。
- Swagger：`/api/docs`，开发默认启用；生产由配置控制。
- 新模型开发：`prisma:migrate` 创建迁移；部署／测试环境用 `prisma:deploy`。

## 代码阅读顺序

1. `src/main.ts`、`src/app.module.ts`：启动、校验、CORS、限流及模块挂载。
2. `prisma/schema.prisma`、`prisma/migrations/`：模型与数据库约束。
3. `src/auth/`：手机号账号、数据库 OTP、JWT 轮换及用户状态校验。
4. `src/gacha/`：抽取事务、计费、库存锁、记录与权益。
5. `src/wallet/`、`src/commerce/`、`src/membership/`：钱包、订单基础及会员。
6. `src/assets/`、`src/storage/`：资产列表和签名下载基础。

## 契约和检查

```bash
pnpm --filter @lumio/api typecheck
pnpm --filter @lumio/api test
pnpm openapi
```

测试会先构建 shared 和 API，再由 Node test runner 执行。PostgreSQL／真实 HTTP 回归通过根目录 `pnpm test:integration` 运行，要求专用 `TEST_DATABASE_URL`；入口执行迁移及模型一致性检查，并拒绝空跑或跳过，输出 JUnit 报告。连接限制和本机验证方式见[自动化测试方案](../../docs/testing.md)。目前未配置独立 API lint 脚本。

OpenAPI 由 DTO／控制器生成到 shared 快照，不能手改。服务端 DTO、shared Zod、移动端调用及迁移要一起核对；现有 client 为手写。

## 配置和部署

生产启动强校验数据库、JWT、OTP、短信网关和 CORS。支付及对象存储在业务调用时检查配置，但“凭证非空”不等于业务可用。

现有充值／会员订单基础、Apple 交易查询、S3 签名逻辑不能视为完整支付／打码交付。关键缺口及实际使用的部署 secrets 见[API 部署](../../docs/DEPLOY-API.md)。

后台账号初始化、生产 Origin 配置与浏览器测试使用方式见[后台说明](../../apps/admin/README.md)。后台不复用普通用户 JWT，首个所有者仅通过运维初始化命令创建。
