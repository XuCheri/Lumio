# Lumio Implementation Roadmap

## Phase 0: Foundation

- Lock v1.0 requirements and compliance rules.
- Choose mobile stack, backend stack and deployment environment.
- Create product taxonomy: avatar, wallpaper, illustration, watermark, PSD, Live2D, bundle.
- Define order, ledger, entitlement and gacha domain models.
- Set up design direction, brand tokens and basic mobile navigation.

Exit criteria:

- PRD, architecture and OpenAPI contract exist.
- Mobile app can show mocked marketplace, gacha and library flows.

## Phase 1: Buyer Marketplace

- Mobile auth shell and guest browse.
- Discover feed, category filter, search and product detail.
- Direct purchase order flow with mocked payment.
- Entitlement library with mocked downloads.
- Favorites, follows and notifications shell.

Exit criteria:

- User can browse, buy a mocked product and see it in Library.

## Phase 2: Gacha Engine

- Pool model, probability versioning, inventory and draw records.
- Single draw and ten draw.
- Result page, full collection progress, duplicate handling.
- Compliance disclosure page.
- Draw idempotency and oversell protection.

Exit criteria:

- User can draw from a published pool; every result has an auditable record.

## Phase 3: Creator Console

- Creator onboarding.
- Shop profile.
- Product upload and file variant management.
- Direct listing and gacha pool configuration.
- Creator order and revenue dashboard.

Exit criteria:

- Creator can submit a listing that admin can approve and buyer can purchase.

## Phase 4: Payments And Delivery

- iOS IAP adapter evaluation and implementation.
- Android payment adapter.
- Wallet ledger and top-up records.
- Signed download URLs.
- CDN image variants and file hash verification.
- Refund and failed delivery handling.

Exit criteria:

- Real payment and real file delivery work in a staging environment.

## Phase 5: Admin, Risk And Launch

- Admin review for products, pools, creators and complaints.
- Copyright case workflow and account restrictions.
- Activity shelves, redemption codes and rankings.
- Observability dashboards.
- Privacy policy, user agreement, creator agreement and blind-box disclosure.

Exit criteria:

- v1.0 launch checklist passes for iOS and Android release candidates.

## Suggested First Sprint

1. Build mocked mobile app shell: Discover, Gacha, Library, Studio, Profile.
2. Implement shared TypeScript domain models.
3. Turn OpenAPI draft into backend tasks.
4. Decide payment policy path for iOS and Android.
5. Build a real gacha simulation test before adding real money.
