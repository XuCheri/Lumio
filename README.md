# Lumio · 光与水

原创图片扭蛋与水印流程交易应用。一期聚焦：自营／入驻商家的多画师奖池，用户抽取后打码下载；创作者制作并售卖水印流程，买家一键应用到自己的图片。首页和会员配套，运营后台管理商家、画师、内容与交易。

**当前状态：账号、商家／画师、奖池发布、私有水印草稿、内容审核、商品固定版本及作者私有试运行已接入；Apple 服务端验签与 App 购买恢复、安卓支付宝下单／验签／恢复已实现。真实渠道验收、公开定价、买家购买授权、D05 规则及抽取后交付仍待完成。** 状态核对日期：2026-09-18；各包本地、原生和部署证据见[开发现状](docs/project-status.md)，不代表已完成线上验收。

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
| [services/worker](services/worker/README.md) | 独立领取持久任务，隔离浏览器渲染水印并回传私有 PNG |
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

当前测试包括 shared Vitest、API Node runner、真实 PostgreSQL／HTTP、后台与 H5 Playwright、Android APK／模拟器，以及部署故障保护。默认 `pnpm test` 不连接数据库；专用 `TEST_DATABASE_URL` 配好后分别运行 `pnpm test:integration`、`pnpm test:e2e` 和 `pnpm test:e2e:mobile`。`pnpm test:mobile-native` 检查双平台 CNG／Hermes；`pnpm test:android-native` 运行[Android 实际安装和系统图片流程](docs/android-native-testing.md)。浏览器与 Android 套件共用 API 端口，应顺序执行。CI 已接入这些检查及生产镜像验证，是否实际执行须核对对应提交；各包证据见[测试方案](docs/testing.md)和[现状](docs/project-status.md)。模拟器测试不能替代双端实体手机及商店验收。

T06b2b 作者固定商品版本试运行：本地 API 34 文件、288 个 runner 检查及 25 份迁移，后台 21 条、H5 42 条旅程均通过；双平台 Hermes 与 Android APK 构建通过，Android 模拟器完整 32 个界面检查点及相册 PNG 字节／像素核对通过。本包尚未部署，见[验证记录](docs/verification/2026-09-18-watermark-product-trials.md)。

修改 API DTO／控制器后运行 `pnpm openapi` 更新共享快照。修改 Prisma 模型时提交迁移并验证存量数据。

## 部署

现有 GitHub Actions 分别构建部署 H5 和 API；仅配置 workflow 不代表已部署成功。

- [API 部署与已知缺口](docs/DEPLOY-API.md)
- [H5 部署与同源 API](docs/aliyun-staging-deployment.md)

本次整理前的规划已[归档](docs/archive/2026-09-07/README.md)。需求、代码现状、工程建议和发布验收分别维护，避免继续沿用旧阶段标签。
