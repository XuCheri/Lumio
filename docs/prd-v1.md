# Lumio v1.0 PRD

## 1. Product Positioning

Lumio（光与水）是原创数字内容的「直购 + 扭蛋」交易平台。它服务两类核心用户：

- 买家：想快速获得原创头像、壁纸、插画、水印、PSD、Live2D 等数字内容，并希望购买、下载、收藏和授权说明都清楚可靠。
- 画师/馆主：想低成本开店、上架、发售、抽取、交付数字作品，并获得稳定结算和版权保护。

v1.0 的竞品参照是《萌物番》。Lumio 需要覆盖其公开可见的核心功能，但不复制体验问题：充值不灵活、图片模糊、页面缺块、下载不稳、包体过大、权限过宽、抽取规则不够透明等。

## 2. v1.0 Principles

- 买前清楚：商品类型、授权范围、是否可商用、是否唯一、是否可二传、交付文件清晰可见。
- 买中顺滑：直购可以直接付款；扭蛋概率、库存、保底、重复处理、退款规则明确。
- 买后可靠：订单、权益、下载链接、文件校验、授权证明和售后记录都可追溯。
- 画师友好：上架流程短，收益、库存、抽取池和粉丝数据可管理。
- 审美优先：界面必须像原创作品的展厅，而不是普通低质电商货架。
- 技术克制：少权限、轻包体、高清预览、缓存友好、弱网可恢复。
- 合规优先：概率公示、记录留存、未成年人保护、内容审核、投诉处理和平台协议内置到流程里。

## 2.1 Visual Experience Requirements

Lumio 的目标用户对画面、排版、图片清晰度和品牌质感敏感。v1.0 的界面标准如下：

- 作品优先：首屏和详情页以高清作品图为核心，不用大面积营销话术抢视觉。
- 低噪声交易：价格、直购、单抽/十连、收藏、下载等控件明确，但不把画面压成普通电商货架。
- 艺术化但可用：保留画廊式留白、克制动效、细腻材质，同时保证按钮、标签、概率和授权信息易读。
- 高清可信：预览图、已购原图和 PSD/Live2D 包的清晰度、尺寸、文件 hash 和授权范围要能被用户感知。
- 品牌调性：光、水、透明、流动、收藏感是主视觉关键词；避免廉价渐变、拥挤贴纸、过度网红化和单一色系。
- 跨端一致：iOS 和 Android 保持同一设计语言，但保留平台原生交互习惯。

## 3. v1.0 Scope

### 3.1 Buyer App

P0:

- 注册/登录：手机号验证码、Apple 登录、游客浏览。
- 首页：推荐、最新、热门馆子、扭蛋池、直购专区、活动入口。
- 分类：头像、壁纸、插画、水印、PSD、Live2D、套装。
- 搜索：作品名、画师名、标签、价格区间、是否可商用、交付类型。
- 商品详情：预览图、文件类型、授权说明、价格、库存、上架时间、画师信息、购买须知。
- 直购：立即购买、订单确认、支付、权益发放、下载。
- 扭蛋：池子详情、概率/库存公示、单抽/十连、抽取结果、重复处理、全收集进度。
- 资产库：已购作品、下载状态、授权证明、PSD/Live2D 文件包、历史订单。
- 收藏/关注：收藏商品、关注画师/馆子、到货/开售提醒。
- 消息：订单、交付、活动、售后、版权提醒。
- 个人中心：钱包/萌币类余额、充值记录、订单、设置、隐私授权。

P1:

- 兑换码、活动券、助力价、累消兑换。
- 榜单：周榜、月榜、馆子榜、收藏榜。
- 买家秀/返图，支持审核后展示。
- 作品举报、盗图投诉、售后申请。

### 3.2 Creator Console

P0:

- 画师入驻：身份资料、收款资料、协议确认。
- 店铺资料：昵称、头像、简介、公告、联系方式、售后规则。
- 商品上架：直购商品、扭蛋池商品、套装商品、限量商品。
- 文件管理：预览图、高清原图、PSD、Live2D、授权说明、缩略图、水印图。
- 定价库存：直购价、扭蛋单价、概率、库存、隐藏款、保底策略。
- 订单看板：成交、下载、售后、退款、投诉。
- 收益看板：待结算、可提现、平台服务费、退款扣回。

P1:

- 批量上架、模板化授权说明、粉丝群公告。
- 活动报名：首发、联名、节日主题、限时池。
- 数据分析：曝光、点击、转化、复购、抽取完成率。

### 3.3 Admin Console

P0:

- 用户、画师、店铺、商品、订单管理。
- 内容审核：敏感内容、侵权、AI/非原创声明、未成年人风险。
- 扭蛋池审核：概率、库存、规则文案、保底逻辑。
- 支付与账务：交易流水、退款、结算、对账。
- 版权风控：投诉、举证、处理结果、封禁、设备限制。
- 系统配置：分类、标签、活动、兑换码、公告。

P1:

- 黑名单/灰名单、设备风险评分、异常交易监控。
- 运营活动编排：专区、榜单、首页楼层、限时活动。

## 4. Key User Flows

### 4.1 Direct Purchase

1. 买家进入商品详情。
2. 查看预览图、文件清单、授权说明和售后规则。
3. 选择直购。
4. 系统创建订单并锁定库存。
5. 用户支付。
6. 支付回调写入账务流水。
7. 系统发放权益并生成下载凭证。
8. 买家在资产库下载文件，查看授权证明。

Success criteria:

- 支付成功后 3 秒内资产库可见。
- 下载失败支持断点重试和重新生成链接。
- 订单、账务、权益三者状态可追溯。

### 4.2 Gacha Purchase

1. 买家进入扭蛋池详情。
2. 查看总库存、每款概率、隐藏款规则、重复处理、保底、截止时间。
3. 选择单抽/十连。
4. 系统校验年龄、余额、库存和风控。
5. 抽取服务按已发布概率快照生成结果。
6. 系统扣款、发放权益、更新库存、记录概率快照和随机种子摘要。
7. 买家看到结果页和全收集进度。

Success criteria:

- 每次抽取都有不可篡改的记录 ID。
- 概率修改必须生成新版本，不影响已创建订单。
- 重复结果的处理方式在抽取前明确。

### 4.3 Creator Upload

1. 画师创建商品或扭蛋池。
2. 上传预览图和交付文件。
3. 填写授权范围、价格、库存、标签。
4. 系统生成缩略图、压缩预览、水印预览和文件校验 hash。
5. 内容审核通过。
6. 上架或定时开售。

Success criteria:

- 文件变体清晰：preview、watermarked_preview、original、psd_package、live2d_package、license。
- 上架前必须完成授权说明和售后规则。
- 大文件上传支持续传和失败重试。

## 5. Differentiators Over Competitor

- 直购直接支付，不强迫用户先充值；充值只作为钱包能力存在。
- 概率、库存、保底和抽取记录公开可查。
- 高质量图片链路：原图、缩略图、低清占位、WebP/AVIF、DPR 适配。
- 更少权限：默认不申请位置、电话、读取日志、查询全部应用等高敏权限。
- 更稳定交付：购买后资产库永久可查，下载链接可刷新，文件校验可见。
- 更轻包体：首包只含基础 UI，图片和活动资源走 CDN。
- 画师工具更完整：批量上架、收益看板、授权模板、粉丝通知。
- 版权处理更透明：投诉单、证据链、处理时限、申诉入口。

## 6. Non-Functional Requirements

- App cold start: target < 2.5s on mainstream Android/iOS devices.
- Home first screen data: target < 1.2s on 4G after cache warmup.
- Image preview: progressive loading, no blurry purchased asset.
- Upload: supports at least 200MB file packages for PSD/Live2D in v1.0 backend contract.
- Availability: API target 99.9% for launch phase.
- Auditability: payment, draw, entitlement and settlement logs are immutable after creation.
- Privacy: request runtime permissions only when the feature needs them.

## 7. Compliance Notes

- 扭蛋/盲盒类玩法需公示抽取规则、商品分布、概率、投放数量和抽取限制。
- 抽取结果记录应长期留存；建议平台按不少于 3 年设计。
- 未成年人保护应内置：年龄声明、监护人同意、消费限额、风控提醒。
- 数字内容要明确退款边界：未下载、已下载、文件损坏、侵权下架等情况分开处理。
- iOS 数字内容支付需重点评估 App Store IAP 规则；Android 需适配国内应用市场与支付渠道要求。

## 8. Launch Metrics

- Buyer activation: first purchase or first draw within 7 days.
- Purchase conversion: product detail to paid order.
- Gacha conversion: pool detail to draw.
- Delivery success: paid order to successful first download.
- Creator activation: first approved listing.
- Repeat purchase: 30-day repeat buyer rate.
- Complaint rate: copyright/sale complaints per 1,000 orders.
- Refund rate and download failure rate.

## 9. v1.0 Open Decisions

- 是否允许 AI 辅助作品上架；如允许，需要标识与审核规则。
- 数字资产授权是否支持商用分层定价。
- 扭蛋重复款的处理：保留、兑换碎片、折扣券、补差价全收集。
- 国内支付接入顺序：微信、支付宝、Apple IAP、应用市场支付。
- 画师结算周期：T+7、T+15 或按售后期结束后结算。
