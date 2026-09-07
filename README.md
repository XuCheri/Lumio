# Lumio · 光与水

原创图片扭蛋与水印流程交易应用。一期聚焦：自营／入驻商家的多画师奖池，用户抽取后打码下载；创作者制作并售卖水印流程，买家一键应用到自己的图片。首页和会员配套，运营后台管理商家、画师、内容与交易。

**当前状态：核心扭蛋和账号已接服务端，H5 水印编辑器已有实现；流程交易、异步出图、后台管理及支付闭环仍待补齐。** 状态核对日期：2026-09-08；不代表已完成线上验收。

## 先读什么

- [文档导航](docs/README.md)
- [一期需求基线](docs/prd-v1.md) · [开发现状与差距](docs/project-status.md)
- [架构与演进方案](docs/architecture.md) · [实施路线图](docs/roadmap.md)
- [2026 年 10 月 1 日上线倒排计划](docs/release-2026-10-01.md)
- [自动化测试方案](docs/testing.md) · [上线验收](docs/pre-launch-checklist.md)

## 工程结构

| 目录 | 责任 |
| --- | --- |
| [apps/mobile](apps/mobile/README.md) | Expo + React Native + RN Web，App／H5 页面和编辑器 |
| [apps/admin](apps/admin/README.md) | Next.js + Ant Design，运营后台 |
| [services/api](services/api/README.md) | NestJS + Prisma + PostgreSQL，业务 API |
| [services/worker](services/worker/README.md) | 图像异步任务规划，尚无可运行工程 |
| [packages/shared](packages/shared/README.md) | 类型、契约、纯函数、模拟数据和 OpenAPI 快照 |
| infra / deploy | Compose、部署脚本及 Nginx 配置 |

## 本地运行

仓库基准为 Node 22（见 `.nvmrc`，最低版本见 `package.json`）和 pnpm 11.8.0。

```bash
pnpm install --frozen-lockfile
pnpm --filter @lumio/mobile web
```

未设置 `EXPO_PUBLIC_API_BASE` 时，App 已接入模块回退本地模拟。连接真实后端的初始化步骤见[API README](services/api/README.md)，然后以绝对 API 地址启动本地 H5：

```bash
EXPO_PUBLIC_API_BASE=http://localhost:3001/api pnpm --filter @lumio/mobile web
```

原生设备需要可访问的开发机地址，不能直接照搬设备自身的 localhost。设置 API 地址也不会自动让社区或第三方登录等未完成模块变为真实业务。

## 自动化检查

```bash
pnpm typecheck
pnpm lint
pnpm test
```

当前测试包括 shared Vitest、API Node runner 和后台 Playwright；默认命令不运行真实 PostgreSQL 集成。配置专用 `TEST_DATABASE_URL` 后运行 `pnpm test:integration`，会执行迁移、数据库／真实 HTTP 回归并输出报告；CI 已加入独立 PostgreSQL job，尚待远端执行验证。空白专用库配置好后，`pnpm test:e2e` 会构建后台生产包并运行真实登录／角色功能测试，已有 3 条旅程本地通过、CI 待远端验证。后续 App／原生测试及测试环境见[测试方案](docs/testing.md)。

修改 API DTO／控制器后运行 `pnpm openapi` 更新共享快照。修改 Prisma 模型时提交迁移并验证存量数据。

## 部署

现有 GitHub Actions 分别构建部署 H5 和 API；仅配置 workflow 不代表已部署成功。

- [API 部署与已知缺口](docs/DEPLOY-API.md)
- [H5 部署与同源 API](docs/aliyun-staging-deployment.md)

本次整理前的规划已[归档](docs/archive/2026-09-07/README.md)。需求、代码现状、工程建议和发布验收分别维护，避免继续沿用旧阶段标签。
