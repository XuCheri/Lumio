# 安卓支付宝购买与恢复

2026-09-12，T07c。安卓充值和会员已接支付宝 APP 支付；iOS 继续使用 StoreKit，网页不开放付款。当前商品价格和会员权益仍以共享目录为准，运营定稿、真实渠道联调及生产验收尚未完成。

## 服务端

- `POST /api/commerce/orders/alipay` 接受商品编号与 UUIDv4 请求编号；订单金额、标题和收款方来自服务端。相同请求编号只创建一个订单，跨用户或换商品复用返回 409。响应包含签名支付串、订单、绝对到期时间和渠道环境。
- 支付串由官方 `alipay-sdk@4.14.0` 按 RSA2 生成，使用 `alipay.trade.app.pay`、`QUICK_MSECURITY_PAY` 和固定 30 分钟到期时间。重试不会延长支付期限。只有待付款、未到期订单可以再次获得支付串。
- `POST /api/commerce/orders/alipay/reconcile` 向固定支付宝网关查单，校验原始响应字节的 RSA2 签名、商户订单号、交易号、金额、有效交易状态及网关返回的付款时间。网关未返回可选付款时间时，记录服务端确认时间并在支付元数据标明来源；不伪称取得了网关时间。金额用整数分比较，不采用浮点四舍五入。
- `POST /api/commerce/alipay/notify` 仅接受有界表单；拒绝重复字段、非字符串字段、RSA 降级、篡改、错误 AppID／收款 PID。表单只解码一次。通知核验后再查当前交易状态，避免过期成功通知为已关闭交易发放权益。处理成功才返回 HTTP 200 和纯文本 `success`；无法确认时让支付宝重试。
- `POST /api/commerce/orders/alipay/cancel` 关闭当前用户尚未付款的支付宝交易，并重新查单。付款先于关闭完成时仍正常到账；不将客户端的取消状态当作退款或已关闭凭据。
- 查单和通知复用订单行锁、渠道交易唯一约束，以及钱包／会员／账本同事务履约。重复通知、查单及重试不会重复发放；会员延长后赠钻失败会一起回滚。只保存核账所需的交易编号与付款时间，不保存通知中的买家账号或整段报文。
- `GET /api/commerce/orders/alipay/pending` 按账号分页返回待付款／待履约订单；每页 20 条及后续游标。重装后无需依赖设备缓存找回订单。已关闭交易、超过支付截止时间并留出 5 分钟同步余量的查无交易订单，才能退为已取消。

## App

本地 Expo 模块 `apps/mobile/modules/lumio-alipay` 仅链接 Android 的官方 `com.alipay.sdk:alipaysdk-android:15.8.42`。`payV2` 在后台线程调用，原生全局锁防止多个收银台重叠；只返回结果状态，不将买家信息或原始票据传入 JS。启动／读取商品／同步订单均不实例化支付 SDK；用户点击付款后才调用。

App 在请求服务端订单之前，将购买意图 UUID 按用户写入 AsyncStorage。HTTP 响应丢失、原生报错、退出收银台或待确认均保留恢复路径；重试同一意图会复用商户订单号。SDK 返回 `9000` 本身不能显示到账，`6001` 也不能自行取消服务端交易。取消会调用服务端关单并查单，其他结果会查单；只有服务端返回 `fulfilled` 才刷新钱包、会员和流水。

应用启动、回到前台以及“同步购买记录”可恢复当前账号的订单。重装后发现仍未付款的服务端订单时，恢复原购买 UUID；继续付款复用原订单，不因本地缓存丢失再创建一笔。登录批次和用户标识在每个异步边界复核；切号后不使用新账号确认旧订单，旧账号本地意图保留供其重新登录恢复。任一恢复失败保留错误状态，不因另一笔成功掩盖失败。

渠道配置无效时不展示可支付商品，也不创建订单。Android 页面标明支付宝支付并提供官方隐私说明链接。全应用隐私政策仍有历史占位条款，正式发布前仍需统一定稿；本次没有将其视为已完成合规验收。

## 部署配置

API `.env.example` 与生产 Compose 已列出以下变量，真实值只能存放于受限服务器配置，不能提交仓库或写入客户端。

| 变量 | 内容 |
| --- | --- |
| `ALIPAY_APP_ID` | 对应环境的 16 位应用编号 |
| `ALIPAY_SELLER_ID` | 对应环境的 16 位收款 PID，以 2088 开头 |
| `ALIPAY_ENVIRONMENT` | `production` 或 `sandbox`，必须显式配置；生产 API 拒绝 sandbox，以免测试付款发放正式余额 |
| `ALIPAY_PRIVATE_KEY` | 应用 RSA 私钥，PEM，至少 2048 位；支持转义换行 |
| `ALIPAY_PUBLIC_KEY` | 该环境的支付宝 RSA 公钥，PEM，至少 2048 位 |
| `ALIPAY_NOTIFY_URL` | 公网 HTTPS，路径必须为 `/api/commerce/alipay/notify` |

主机只向固定正式网关 `https://openapi.alipay.com/gateway.do` 或沙箱网关 `https://openapi-sandbox.dl.alipaydev.com/gateway.do` 查单／关单，不接受客户端提供网关。响应超时 10 秒、最大 128 KiB，不跟随重定向。公开通知有独立频率限制和 64 KiB 表单上限。

## 验收边界和后续

[本包验证记录](verification/2026-09-12-alipay-app-pay.md)区分真实密码学／HTTP／数据库、模拟 SDK、Android 原生构建及界面回归。自动化只使用临时 RSA 密钥和专用数据库，不连接真实支付网关，不发起真实扣款。

仍须使用支付宝专用沙箱应用／账号和安卓实体设备完成：实际拉起支付宝、取消／成功付款、杀进程恢复、真实异步通知与查单，以及确认最终定价后的正式小额验收。未部署本机保存的真实私钥，也未以“支付宝后台开通成功”代替实际支付验收。

未在支付宝形成交易的签名订单不能通过关单伪装成已作废，需等待绝对支付期限后核实；期间可继续同一商品或同步记录。自动退款、退款后的余额／会员处理、分账结算依赖 D08；流程商品购买与授权依赖 T06／D05。当前支付目录仅为充值和会员。

参考：[支付宝官方 Node SDK](https://github.com/alipay/alipay-sdk-nodejs-all)、[官方 Android SDK 分发](https://central.sonatype.com/artifact/com.alipay.sdk/alipaysdk-android/15.8.42)、[Expo 本地模块](https://docs.expo.dev/workflow/customizing/)、[支付宝客户端隐私说明](https://opendocs.alipay.com/open/54/01g6qm)。

交易字段参考：[支付宝交易查询](https://developer.alibaba.com/docs/doc.htm?articleId=757&docType=4&treeId=180)、[可选付款时间字段](https://developer.alibaba.com/docs/doc.htm?articleId=104634&docType=1&treeId=140)、[未付款交易关闭](https://developer.alibaba.com/docs/api.htm?apiId=1058&docType=4)。
