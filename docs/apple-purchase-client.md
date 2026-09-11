# App 内购买与未完成交易恢复

T07b，2026-09-12。在 T07a 服务端 Apple 验签和订单绑定基础上，接入 iOS StoreKit 调用、充值／会员入口和未完成交易恢复。当前验证范围见[本包记录](verification/2026-09-12-apple-purchase-client.md)。真实沙盒、退款及服务器部署仍未完成。

## 购买路径

1. App 完成真实登录后，读取服务端商品目录、渠道状态和 App Store 的商品信息。只有商品编号、人民币价格和类型都匹配的商品可购买；充值须为 consumable，当前固定期限会员须为 non-renewing-subscription。会员价格和权益仍需 D07 最终确认。
2. 点击购买先由服务端创建订单，生成订单专属 UUID。App 将该 UUID 作为 `appAccountToken` 传给 StoreKit，数量为 1，关闭自动结束交易。
3. 收到交易后，App 将 UUID 与交易号交给服务端。只有当前 App 账号拥有对应订单，且官方验签、商品／应用／环境及购买绑定全部通过，才执行原子履约。
4. App 确认服务端返回已履约且绑定一致后刷新钱包、会员和流水，再结束 StoreKit 交易。失败保留未完成交易，便于下次恢复；重复回调与并发确认不重复到账。

充值和会员按钮显示 App Store 的价格。没有真实商品、未登录或渠道不可用时不能付款；真实 API 模式不再调用开发赠钻。Android 与网页入口明确显示暂未开放，后续接入中国区微信／支付宝支付。

## 恢复与账号隔离

购买控制器挂在根布局，切换页面不会丢弃监听。登录完成、App 回到前台时读取未完成交易；用户也可点击「同步购买记录」主动调用 StoreKit 同步。服务端新增：

```http
POST /api/commerce/orders/apple/recover
Authorization: Bearer <当前账号令牌>
Content-Type: application/json

{"appAccountToken":"<订单 UUID v4>","transactionId":"<Apple 数字交易号>"}
```

接口按当前用户与 UUID 查找订单，然后复用 T07a 的完整核验和事务，不依赖本地保存的 orderId。卸载重装后的未完成交易仍能恢复；已经完成的消费品余额和会员权益由服务端账号保存，不通过本地补发恢复。

同一个 Apple 账号可能服务多个 App 账号。非当前 App 用户的交易返回 404，客户端保留交易、不发放、不结束。退出或切换账号后，旧请求不会为新账号刷新权益或继续付款；同步鉴权世代检查早于 React 重新绑定，避免短暂身份窗口。

启动扫描、恢复和交易确认期间禁止再次购买。取消付款可重试；等待批准、网络中断和结果不明时保留待确认状态，重新读取商品不会解除它。结果未知时不指导用户再次扣款。App Store 交易已到账但结束交易失败时，可继续幂等确认后重试结束。

## 原生配置

依赖固定为 `expo-iap@5.5.1`，没有放宽 pnpm 依赖发布等待规则。iOS 通过 Expo 原生模块自动链接 `ExpoIapModule`；Android 在 `apps/mobile/package.json` 的 `expo.autolinking.android.exclude` 排除 `expo-iap`，不引入 Google Play Billing。未添加会修改 Android Billing 配置的通用插件。

平台文件 `apple-store.ios.ts` 加载实际 SDK；其他平台使用空适配器。Expo Go 或未重新编译的开发客户端缺少原生模块时显示暂不可购买。增加依赖后需要重新生成、安装原生应用，不能仅更新 JavaScript。

`pnpm test:mobile-native` 核对两个平台的模块解析和权限，再编译 Hermes／DOM 资源。它不能代替 CocoaPods、Xcode、IPA 或 iPhone 上的 StoreKit 验收。

参考：[Expo 内购接入](https://docs.expo.dev/guides/in-app-purchases/)、[Expo 原生模块自动链接](https://docs.expo.dev/modules/autolinking/)、[OpenIAP Expo 接入](https://openiap.dev/docs/setup/expo)。具体调用以锁定 SDK 的类型和实现为准。

## 发布前仍需完成

- 完整 Xcode、签名和真实 iOS 安装，确认 CocoaPods 依赖及 native 模块加载。
- Apple 开发者账户／App Store Connect 应用、商品和人民币价格配置，正式会员规则；服务端配置见 [T07a](apple-iap-verification.md)。
- 沙盒真实充值和会员购买、取消、延迟批准、断网／杀进程／重装、多个 App 账号、重复恢复，逐项核对服务端订单和账本。
- Apple 服务端通知、退款及权益处理；微信／支付宝原生支付；水印流程商品与授权（D05）；双端商店签名和生产验收。

本包不新增数据库迁移，依赖 T07a 已有的支付绑定列及唯一约束；先部署服务端恢复接口，再发布含 StoreKit 的客户端。未部署时客户端无法确认新交易，应保持购买渠道未开放。
