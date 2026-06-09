# Competitor Coverage: 萌物番 -> Lumio v1.0

This matrix turns the observed competitor feature set into Lumio v1.0 requirements. Public competitor details should be rechecked before final launch, but the coverage target is clear: Lumio should match the major public workflows and improve reliability, transparency and creator tooling.

## Public Sources To Recheck

- App Store: https://apps.apple.com/cn/app/%E8%90%8C%E7%89%A9%E7%95%AA/id6746767665
- Xiaomi app listing: https://app.mi.com/details?id=com.otakucloud.mowo
- Blind box guidance from SAMR: https://www.samr.gov.cn/zw/zfxxgk/fdzdgknr/zfjcs/art/2023/art_e2facd76a7fb4e90b03912cffb5e7d53.html

## Feature Coverage Matrix

| Competitor capability | Lumio v1.0 coverage | Lumio improvement |
| --- | --- | --- |
| 原创头像获取 | Avatar category, direct purchase, gacha pools, creator shops | Add license proof, clear file variants, high-res delivery |
| 壁纸/插画内容 | Wallpaper and illustration categories | DPR-aware previews, purchased original never uses compressed preview |
| 水印专区 | Watermark category and purchasable watermark packs | Usage rules and template previews before purchase |
| PSD 下载 | PSD package file variant | File hash, package size, version history, resumable download |
| Live2D 下载 | Live2D package file variant | Zip manifest, dependency list, model preview contract |
| 扭蛋机台 | Gacha pool module with single/ten draw | Probability versioning, inventory visibility, draw audit record |
| 直购 | Direct order workflow | Direct payment where channel allows; wallet is optional |
| 独家专区/活动专区 | Featured collections and campaign shelves | Configurable start/end time, creator participation workflow |
| 全收集标签 | Collection progress per pool | Duplicate handling, completion reward, progress in asset library |
| 周榜/月榜 | Ranking service | Separate buyer-facing popularity and creator revenue rankings |
| 助力价/优惠 | Coupon, assisted price, campaign price | Abuse prevention, clear expiry, explainable discount source |
| 兑换码 | Redemption code service | Per-code usage limits, audience targeting, audit logs |
| 累消兑换 | Spend milestone rewards | Transparent progress bar and reward inventory |
| 画师/馆子 | Creator shop and storefront | Creator console with batch listing and revenue dashboard |
| 云黑码/黑名单 | Copyright and risk case system | Transparent complaint, appeal, evidence, and processing timeline |
| 充值/萌币 | Wallet and ledger | Flexible top-up, direct checkout support, channel-specific payment adapter |
| 订单后下载 | Entitlement library | Persistent asset library, refreshable URLs, retry and hash verification |
| 用户评价痛点：卡顿/缺块 | Cached feeds, skeleton loading, pagination resilience | API fallbacks, empty states, telemetry for failed shelves |
| 用户评价痛点：图片模糊 | Multi-variant image pipeline | Sharp previews, explicit original file delivery |
| 用户评价痛点：充值选项少 | Flexible payment UX | Direct payment and custom top-up where allowed |
| 权限较多 | Minimal runtime permissions | No location/phone/log/all-app permissions unless a feature truly requires it |

## Competitive Strategy

Lumio should not try to win v1.0 only by having more inventory. The sharper wedge is:

- Better buying experience: direct checkout, fewer payment surprises, transparent draw rules.
- Better delivery experience: purchased files are easy to find, redownload and verify.
- Better creator experience: listing and settlement tools are professional from day one.
- Better trust posture: fewer permissions, visible compliance, fair complaint handling.

## Must-Have v1.0 Parity Checklist

- Buyer app for iOS and Android.
- Browse, search, category, product detail.
- Direct purchase.
- Gacha pools with single/ten draw.
- Avatar, wallpaper, illustration, watermark, PSD, Live2D content types.
- Creator storefronts.
- Purchased asset library.
- Wallet/payment records.
- Ranking/activity shelves.
- Redemption/campaign mechanism.
- Copyright complaint and risk account restriction.
- Admin review for content, gacha rules and payments.
