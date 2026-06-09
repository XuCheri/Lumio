# Lumio Technical Architecture

## 1. Architecture Goals

- Build once for iOS and Android while keeping room for native payment and file-download differences.
- Keep the gacha engine auditable and isolated from general marketplace code.
- Treat digital asset delivery as an entitlement problem, not only a file URL problem.
- Keep payment, wallet and creator settlement in a ledger-first model.
- Reduce app size by moving content, previews and campaign assets to CDN.

## 2. Proposed Stack

| Layer | Recommendation | Reason |
| --- | --- | --- |
| Mobile | Expo + React Native + TypeScript | Fast cross-platform delivery for Android/iOS |
| API | TypeScript REST service | Simple mobile integration and OpenAPI compatibility |
| Database | PostgreSQL | Strong transactional consistency for orders/draws/ledger |
| Cache/locks | Redis | Idempotency keys, draw locks, hot feed cache |
| Storage | S3-compatible object storage | Digital assets, previews, PSD/Live2D packages |
| CDN | CloudFront/Cloudflare/CDN vendor | Fast preview and signed download distribution |
| Queue | BullMQ/SQS/RabbitMQ | Image processing, file scanning, notifications |
| Search | Meilisearch/OpenSearch | Creator/product/tag search |
| Analytics | Event pipeline | Conversion, draw, delivery and creator metrics |

## 3. High-Level System

```mermaid
flowchart LR
  Buyer["Buyer App iOS/Android"] --> API["Lumio API"]
  Creator["Creator Console"] --> API
  Admin["Admin Console"] --> API
  API --> DB["PostgreSQL"]
  API --> Redis["Redis"]
  API --> Storage["Object Storage"]
  API --> CDN["CDN / Signed URLs"]
  API --> Pay["Payment Adapters"]
  API --> Queue["Async Jobs"]
  Queue --> Media["Media Processing"]
  Queue --> Risk["Risk & Copyright Review"]
  Queue --> Notify["Push / Message Service"]
```

## 4. Core Services

### 4.1 Identity Service

- Users: buyer, creator, admin roles.
- Login: phone OTP, Apple login, optional WeChat later.
- Age and guardian consent flags for gacha compliance.
- Device binding for risk control, but avoid invasive permission collection.

### 4.2 Catalog Service

- Products, categories, tags, creators, shops, campaigns.
- Product file variants: preview, watermarked preview, original, PSD package, Live2D package, license.
- Product states: draft, submitted, approved, scheduled, live, paused, sold_out, removed.

### 4.3 Gacha Service

The gacha service should be its own module with strict boundaries.

- Pool version: rules and probabilities are immutable after publish.
- Inventory: each item has total stock and remaining stock.
- Draw request: idempotency key, user, pool, quantity, payment source.
- Draw result: item IDs, probability snapshot, random seed digest, timestamp.
- Compliance: published probability, stock and record retention.

Implementation notes:

- Use a transaction for payment hold, draw, inventory decrement and entitlement creation.
- Use Redis or database advisory locks per pool to prevent overselling.
- Generate a new pool version whenever probabilities or inventory rules change.
- Store draw record even if result display fails.

### 4.4 Order & Ledger Service

- Orders represent user intent to buy.
- Payments represent external payment attempts.
- Ledger entries represent internal money movement.
- Entitlements represent what the user owns.
- Creator settlement reads from immutable ledger entries after refund/complaint windows.

Ledger entry examples:

- buyer_top_up
- direct_purchase_debit
- gacha_draw_debit
- platform_fee_credit
- creator_pending_credit
- refund_credit
- settlement_paid

### 4.5 Asset Delivery Service

- All purchased assets are delivered through entitlements.
- Download URLs are short-lived and can be refreshed.
- File variants store size, mime type, hash, storage key and visibility rules.
- Purchased originals should not use the compressed preview pipeline.
- Large PSD/Live2D packages should support resumable upload and download.

### 4.6 Copyright & Risk Service

- Copyright complaints with evidence uploads.
- Status flow: submitted, triage, action_required, accepted, rejected, appealed, resolved.
- Restriction flow: warning, purchase_limit, listing_limit, account_suspend, device_block.
- Keep appeal path visible to avoid opaque "black box" enforcement.

## 5. Data Model Draft

```mermaid
erDiagram
  USER ||--o{ ORDER : places
  USER ||--o{ ENTITLEMENT : owns
  USER ||--o{ WALLET_LEDGER_ENTRY : has
  CREATOR ||--o{ SHOP : owns
  SHOP ||--o{ PRODUCT : lists
  PRODUCT ||--o{ FILE_VARIANT : delivers
  PRODUCT ||--o{ ORDER_ITEM : purchased_as
  GACHA_POOL ||--o{ GACHA_POOL_VERSION : publishes
  GACHA_POOL_VERSION ||--o{ GACHA_ITEM : contains
  GACHA_POOL_VERSION ||--o{ GACHA_DRAW : draws
  GACHA_DRAW ||--o{ GACHA_DRAW_RESULT : yields
  ORDER ||--o{ ORDER_ITEM : contains
  ORDER ||--o{ PAYMENT : paid_by
  ORDER_ITEM ||--o{ ENTITLEMENT : grants
  PRODUCT ||--o{ COPYRIGHT_CASE : disputed_by
```

## 6. Mobile App Structure

- Discover: browse shelves, categories, search and product cards.
- Gacha: pool cards, probability disclosure, draw controls and result preview.
- Library: owned assets, downloads, license proof and redownload.
- Studio: creator dashboard, listings, order and settlement summary.
- Profile: wallet, orders, settings, privacy, support.

## 7. Payment Strategy

Payment must be channel-aware:

- iOS: evaluate Apple IAP for digital content and wallet top-up. Keep a payment adapter boundary so policy changes do not rewrite order logic.
- Android: support app-store-specific payment where required; otherwise WeChat Pay/Alipay adapters.
- Internal wallet: optional balance for gacha and campaign flows, backed by immutable ledger.
- Direct checkout: preferred UX when app-store/payment policy allows.

## 8. Security And Privacy

- Do not request location, phone state, call logs, app list or log-reading permissions for v1.0 buyer flows.
- Use signed URLs and entitlement checks for all paid files.
- Scan uploaded files for malware and forbidden content before publishing.
- Keep admin access behind RBAC and audit logs.
- Use idempotency keys for payment callbacks, order creation and draw requests.

## 9. Observability

Track these events from day one:

- feed_loaded, feed_shelf_failed
- product_viewed, product_favorited
- checkout_started, payment_succeeded, payment_failed
- gacha_pool_viewed, gacha_draw_started, gacha_draw_completed
- entitlement_created, download_started, download_failed, download_completed
- creator_listing_submitted, listing_approved, settlement_created
- complaint_submitted, complaint_resolved

## 10. Technical Risks

- Payment policy mismatch between iOS, Android and China app stores.
- Gacha oversell or untraceable probability changes.
- Large asset upload/download instability.
- Copyright disputes around "original" claims.
- App performance degradation if preview images are not resized and cached correctly.
