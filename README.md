# 光与水 Lumio

Lumio（中文名：光与水）是面向原创头像、壁纸、插画、水印、PSD、Live2D 等数字内容的跨端交易平台。v1.0 的目标是覆盖《萌物番》公开可见的核心能力，并在购买链路、抽取透明度、高清交付、画师经营、性能和合规体验上做出明显优化。

## v1.0 Product Goal

- 支持 iOS 和 Android，首选 React Native + Expo 作为跨端移动端方案。
- 支持原创内容的直购、扭蛋、限量发售、全收集、活动兑换、排行榜和画师店铺。
- 支持头像、壁纸、插画、水印、PSD、Live2D 等数字资产的预览、购买、下载、授权说明和资产库管理。
- 支持买家账号、钱包/订单、权益交付、售后记录、收藏、关注和消息通知。
- 支持画师/馆主上架、库存、抽取池配置、文件交付、收入看板和版权保护。
- 支持合规抽取：概率公示、投放数量公示、抽取记录留存、未成年人保护、退款/售后规则。

## Repository Map

- [docs/prd-v1.md](/Users/yctl/Desktop/codework/Lumio/docs/prd-v1.md): v1.0 产品需求文档。
- [docs/competitor-coverage.md](/Users/yctl/Desktop/codework/Lumio/docs/competitor-coverage.md): 萌物番功能覆盖与 Lumio 优化矩阵。
- [docs/architecture.md](/Users/yctl/Desktop/codework/Lumio/docs/architecture.md): 移动端、后端、数据、支付、扭蛋和资产交付架构。
- [docs/implementation-roadmap.md](/Users/yctl/Desktop/codework/Lumio/docs/implementation-roadmap.md): 从 0 到 v1.0 的交付路线。
- [apps/mobile](/Users/yctl/Desktop/codework/Lumio/apps/mobile): Expo/React Native 移动端骨架。
- [services/api/openapi.yaml](/Users/yctl/Desktop/codework/Lumio/services/api/openapi.yaml): v1.0 API 契约草案。
- [packages/shared/src/domain.ts](/Users/yctl/Desktop/codework/Lumio/packages/shared/src/domain.ts): 前后端共享领域类型。

## Suggested Stack

- Mobile: Expo SDK 56, React Native, TypeScript.
- API: TypeScript service layer, REST first, WebSocket/SSE for notifications later.
- Data: PostgreSQL for transactions, Redis for draw locks/idempotency/cache, object storage + CDN for digital assets.
- Payments: iOS IAP adapter, Android/China channel payment adapter, internal ledger for wallet and creator settlement.
- Delivery: preview image, purchased original, PSD package, Live2D package, watermark material and license metadata stored as separate file variants.

## Local Status

The mobile app scaffold is intentionally dependency-light. Install dependencies before running:

```bash
cd apps/mobile
npm install
npm run ios
npm run android
```

If using pnpm/yarn or a native React Native setup instead of Expo, keep the product contracts in `docs/` and `packages/shared/` as the source of truth.

## Experience Direction

Lumio is not a plain marketplace UI. The buyer audience is visually sensitive and the creator audience expects the product to protect the dignity of their work. The v1.0 mobile prototype therefore starts from a gallery-like interface: large artwork previews, restrained controls, clear license/download states, transparent gacha disclosures, and creator tools that feel professional rather than noisy.
