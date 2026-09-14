# 阿里云验证码接入

2026-09-14。本模块为登录、注册、找回密码和换号提供验证码发送，复用现有 OTP 接口及 App 表单。正式运营仍需短信签名、关联模板、RAM 凭据和真实收信验收；配置完整不表示审核获批或短信已送达。

## 配置

服务端 `.env` 及 Compose 均支持以下配置，勿将密钥放进 App、前端环境变量、Git 或应用日志。

| 变量                           | 用途                                                       |
| ------------------------------ | ---------------------------------------------------------- |
| `SMS_PROVIDER=aliyun`          | 显式选择阿里云                                             |
| `SMS_ALIYUN_ACCESS_KEY_ID`     | 专用 RAM 凭据 ID                                           |
| `SMS_ALIYUN_ACCESS_KEY_SECRET` | 对应密钥                                                   |
| `SMS_ALIYUN_SECURITY_TOKEN`    | 仅使用 STS 临时凭据时填写；需在到期前更新                  |
| `SMS_ALIYUN_SIGN_NAME`         | 已审核且与模板关联的签名，准确填写控制台名称               |
| `SMS_ALIYUN_TEMPLATE_CODE`     | 已审核验证码模板编号，四个场景共用；模板变量仅 `${code}`   |
| `SMS_TIMEOUT_MS`               | 连接、读取超时各自的毫秒数，默认 5000；支持 100–30000 整数 |

短信请求只发给固定的 `https://dysmsapi.aliyuncs.com`，保持 TLS 校验。使用阿里云官方 `@alicloud/dysmsapi20170525@4.6.0`、`@alicloud/openapi-core@1.0.8`、`@darabonba/typescript@1.0.5` 完成签名和响应解析；直接使用上述专用凭据，不读取其他云账号的默认凭据链。RAM 最小操作权限为 `dysms:SendSms`、资源 `*`。[官方 SendSms 接口与权限](https://help.aliyun.com/zh/sms/developer-reference/api-dysmsapi-2017-05-25-sendsms)

旧网关保持兼容：配置 `SMS_PROVIDER=gateway`、`SMS_GATEWAY_URL` 和 `SMS_GATEWAY_TOKEN`。生产令牌至少 32 字符；统一 timeout 留空时使用旧 `SMS_GATEWAY_TIMEOUT_MS`，二者均空时用 5000。网关须以 2xx 表示接受发送，明确拒绝用 4xx。通道调用失败不会改用另一个通道发送。

未指定 provider 时，已有网关配置继续走 gateway；开发环境完全无短信配置时使用 mock。阿里云配置存在时必须显式选择 provider，防止遗漏配置造成假发送。生产启动拒绝 mock、不完整配置及非法 timeout。仅 mock 返回 `devCode`；开发环境选择真实通道也不返回验证码。`GET /api/commerce/status` 的 `sms.ready` 按实际选定通道检查配置，mock 为 false；该状态不连接运营商探测。

根 `.env.example`、`services/api/.env.example` 和生产 Compose 已同步。SDK 自带编译后的 JavaScript；其仅针对旧 Node 10/12 安装类型依赖的 postinstall 被明确禁用，项目 Node 22 不需要执行该脚本。

## 发送结果与并发

HTTP 200 且响应 `Code=OK` 表示阿里云接受请求，不代表手机已收到。HTTP 200 的业务拒绝和明确 4xx 返回业务错误；不把请求成功发出视为短信成功。[官方响应语义](https://help.aliyun.com/zh/sms/developer-reference/api-dysmsapi-2017-05-25-sendsms)

SendSms 不支持幂等，SDK 使用 `Config.retryOptions.retryable=false` 关闭自动重试。网络错误、5xx、空／畸形响应或其他无法确认的结果不会自动补发；保留原验证码及 60 秒冷却，用户若实际收到仍可使用。明确拒绝会只撤销本次签发，允许用户修正或重试。不要因一次超时改用另一通道重发。[官方 SDK 重试实现](https://github.com/aliyun/darabonba-openapi/blob/master/ts/src/client.ts)

数据库通过唯一键及单条条件写入裁决同手机号同场景的发送；并发请求只有一个创建挑战。每次签发使用新的 UUID，迟到失败、过期清理、错误计数和验证均绑定这一代。即使随机验证码恰好相同，旧请求也不能撤销或消费新挑战。所有签发时间显式保存为 UTC，保持现有无时区列与 Prisma 的语义一致。验证码仅以 HMAC 保存，有效期五分钟、错误上限五次；业务事务失败仍回滚验证码消费。

日志只记录固定错误分类，不附带原始 SDK 错误、上游自由文本、签名 URL、密钥、手机号或验证码。发送确认与真实收信状态分开，当前未接入运营商送达回执。

## 上线验收

1. 用户完成签名和模板审核与关联；申请状态仍以[外部事项](user-actions.md)为准。
2. 在服务器私有环境配置 RAM 凭据、签名与模板，选择 aliyun；重新部署后核对启动和配置状态。
3. 经用户授权，以本人测试号码完成收信、正确／错误验证码、频控、找回密码及换号。核对控制台受理／回执记录和日志脱敏。

自动化测试明确使用 mock 或拦截的 SDK transport，不发送收费短信。实际运行结果见[验证记录](verification/2026-09-14-aliyun-sms.md)。
