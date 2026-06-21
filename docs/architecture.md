# 技术架构

## 目标
一套代码上 iOS/Android/H5；扭蛋引擎可审计且与商城隔离；交付即权益（账本制）；隐形溯源贯穿交付；轻包体（资源走 CDN）。

## Monorepo
pnpm workspaces + Turborepo，全栈 TypeScript，前后端共享 `packages/shared`（zod schema → 推断类型 → mock/校验）。

```
apps/mobile      Expo + RN + RN Web（买家 + 画师台）
apps/admin       Next.js + Ant Design Pro（管理后台）
services/api      NestJS（identity/catalog/gacha/order-ledger/delivery/social/watermark/risk）
services/worker   BullMQ（媒体/水印合成/盲水印/扫描/通知）
packages/shared   领域类型 + zod + API client
infra/            docker-compose、nginx、EAS
```

## 选型（不造轮子）
- 前端：Expo SDK 56 + Expo Router、**NativeWind v5 + Tailwind v4**（react-native-css；CSS 变量语义色 + 暗色；metro `globalClassNamePolyfill: true`）、TanStack Query、Zustand、React Hook Form + Zod、Reanimated、expo-image、Sentry。
- 后端：NestJS、PostgreSQL + Prisma、Redis(ioredis)、BullMQ、Meilisearch、S3 兼容(MinIO/阿里云 OSS)、sharp + 盲水印库、JWT(jose) + 多渠道 OAuth、@nestjs/swagger。
- 后台：Next.js + Ant Design Pro（CRUD/审核/图表）。

## 扭蛋引擎
池版本发布后不可变；改动 → 新版本。按池 Redis/DB 锁防超卖。抽取事务：支付占用→抽取→扣库存→建权益（失败也落记录）。记录含概率快照 + 随机种子摘要。服务端权威 RNG，前端只做动画。上线前统计学仿真测试。

## 订单/账本/交付
Order / Payment / LedgerEntry(不可变) / Entitlement。交付走签名短时 URL（可刷新）；变体存 size/mime/hash/key + 溯源 ID；大包断点续传；干净母版与嵌入版分离。

## 反盗版（见 PRD §4 / 方案 §5）
显性水印（水印坊）+ 隐形盲水印（每次付费出图嵌入溯源 ID）+ 泄漏反查（上传被盗图→提取→定位买家→风控：警告/限购/限上架/封号/封设备）。盲水印用成熟频域算法库（DWT‑DCT‑SVD），pHash 指纹兜底。

## 支付
渠道适配层：微信/支付宝/应用内币种/Apple IAP(RevenueCat)/应用市场。直购优先直付。

## 安全与隐私
最小权限（v1 不申请定位/电话/通话记录/应用列表/读日志）；签名 URL + 权益校验；上传文件扫描；RBAC + 审计日志；支付回调/下单/抽取用幂等键。

## 可观测
Sentry + 事件埋点：feed_loaded、checkout_*、gacha_draw_*、download_*、social_*、bind_*。
