# Apple 购买核验与订单绑定

更新：2026-09-12。此包补齐现有充值／固定时长会员订单的服务端核验，不表示 StoreKit 客户端、App Store Connect 商品、真实沙盒、退款或水印商品购买已经完成。验证与交付结果见[本包记录](verification/2026-09-12-apple-iap.md)。

## 订单到到账

1. 已登录用户通过 `POST /api/commerce/orders` 选择现有 SKU 和 `apple_iap`。服务端生成随机 UUID，存入该订单的 `Payment.appAccountToken`，并在订单响应中返回；客户端不能指定它。
2. 接入 StoreKit 时，必须将响应里的 UUID 原样作为 `appAccountToken` 传入购买选项。该标识关联订单和当前 App 用户，不是登录令牌。客户端成功购买后，调用 `POST /api/commerce/orders/apple`，提交订单 ID 和 Apple transactionId；接口成功状态码为 201。
3. 服务端向明确指定的 Apple 环境查询该交易，限制请求时长、响应大小并拒绝重定向。使用 Apple 官方验签库、仓库固定的 Apple 根证书验证签名、证书链、证书状态、bundleId 和 environment。
4. 验签后再核对交易号、商品、订单绑定、数量、购买归属、购买时间和交易状态。充值对应 Consumable；现有固定时长会员对应 Non-Renewing Subscription。自动续订、家庭共享、撤销／升级失效交易和不匹配的票据均不能走这条到账路径。
5. 数据库事务锁定订单后重读商品、金额、渠道及购买绑定，再写入支付证据、钱包流水或会员权益。同一交易重复确认不重复发放；绑定或订单状态在外部查询期间改变时拒绝履约。`paidAt` 记录已验证的购买时间。

## 配置与失败处理

| 配置 | 用途 |
| --- | --- |
| `APPLE_IAP_BUNDLE_ID` | 与已发布 App 的 Bundle ID 一致 |
| `APPLE_IAP_ISSUER_ID`、`APPLE_IAP_KEY_ID` | App Store Connect 的 IAP API 密钥标识 |
| `APPLE_IAP_PRIVATE_KEY` | 对应 P-256 私钥；可使用 PEM 或原有正文格式 |
| `APPLE_IAP_ENVIRONMENT` | 显式填写 `sandbox` 或 `production`，空值／拼写错误拒绝使用，不自动切换环境 |
| `APPLE_IAP_APP_ID` | 生产验证器需要 App Store Connect 数字 App ID；交易的 App 归属由签名中的 bundleId 校验 |

Apple 的 `commerce/status.ready` 现在检查上述本地配置及私钥格式；它仍不能证明渠道联网成功、商品获批或客户端购买完成。其余渠道的 ready 仍只是原有凭证存在性检查。

交易不存在或验签／绑定失败返回 400；历史订单无绑定及履约冲突返回 409；Apple 查询或在线证书核验暂不可用返回 503，可在同一订单上重试。失败不记录已付款、不发钻石／会员，也不保存未验证的交易作为支付证据。

生产路径没有可配置的测试根证书、跳过签名或关闭在线证书检查开关。测试使用临时生成的本地证书与独立数据库，替换外部响应和测试信任根，继续执行官方验签器及业务校验。

## 数据迁移与未完项

迁移 `20260912000000_apple_purchase_binding` 仅增加可空 UUID、唯一索引和渠道约束。历史支付的交易号、证据、订单状态与余额保留；不会根据旧的商品编号自动补造购买绑定。历史未绑定订单无法直接使用新确认接口发放权益，需要重新下单或对实际已付款记录人工核账，不能再次收费来代替核账。

下一步仍需接入 StoreKit 购买／恢复及待完成交易处理，配置正式商品，验证真实沙盒，处理 Apple 服务端通知、退款与撤销。水印流程商品、使用授权和价格规则依 D05，当前包没有替用户决定这些规则。

官方依据：[Apple 服务端库与根证书接入](https://github.com/apple/app-store-server-library-node#verification-usage)、[Apple PKI](https://www.apple.com/certificateauthority/)。依赖固定为 `@apple/app-store-server-library@3.1.0`，根证书来源与 SHA-256 保留在源码中。
