import { z } from "zod";

/**
 * 光与水 / 黑潮 — 领域模型（单一事实来源）
 * zod schema -> 推断 TS 类型（见 types.ts）-> 驱动前端 mock 与后端校验。
 * 命名保持英文字段 + 中文枚举 label 由前端负责，便于跨端/后端复用。
 */

// ---------------------------------------------------------------------------
// 枚举
// ---------------------------------------------------------------------------

/** 作品/商品分类 */
export const ProductCategory = z.enum([
  "avatar", // 头像
  "wallpaper", // 壁纸
  "illustration", // 插画
  "couple", // 双人·情侣款
  "bestie", // 双人·闺蜜款
  "watermark", // 水印
  "psd", // PSD 分层包
  "live2d", // Live2D
  "bundle", // 套装
]);

/** 交付文件类型 */
export const DeliveryType = z.enum([
  "image",
  "watermark_pack",
  "psd_package",
  "live2d_package",
  "bundle",
]);

/** 文件变体（母版/预览/水印/溯源版分离） */
export const FileVariantKind = z.enum([
  "preview", // 压缩预览（带显性水印或低清）
  "watermarked_preview", // 显性水印预览
  "original_master", // 干净母版（平台内部，永不直发）
  "traced_original", // 含隐形溯源盲水印的交付原图
  "psd_package",
  "live2d_package",
  "license", // 授权说明文件
]);

/** 商品状态机 */
export const ProductStatus = z.enum([
  "draft",
  "submitted",
  "approved",
  "scheduled",
  "live",
  "paused",
  "sold_out",
  "removed",
]);

/** 创作者入驻模式：画师直约(自营) / 用户入驻 */
export const CreatorModel = z.enum(["direct_signed", "user_onboarded"]);

/** 稀有度 */
export const Rarity = z.enum(["normal", "rare", "hidden"]); // 常规 / 稀有 / 隐藏款

/** 抽法 */
export const DrawMode = z.enum(["single", "triple", "five", "ten"]); // 单/三连/五连/十连

/** 扭蛋池档位 */
export const PoolTier = z.enum(["daily_free", "standard", "limited"]); // 每日免费 / 普通付费 / 限定

/** 支付渠道 */
export const PaymentChannel = z.enum([
  "wechat_pay",
  "alipay",
  "apple_iap",
  "android_store",
  "wallet", // 应用内余额
]);

/** 应用内币种 */
export const CurrencyKind = z.enum(["diamond", "gacha_ticket", "cny"]); // 钻石 / 扭蛋券 / 人民币

/** 订单状态机 */
export const OrderStatus = z.enum([
  "pending",
  "paid",
  "fulfilled",
  "cancelled",
  "refunding",
  "refunded",
  "failed",
]);

/** 账本科目（不可变） */
export const LedgerEntryType = z.enum([
  "buyer_top_up",
  "direct_purchase_debit",
  "gacha_draw_debit",
  "platform_fee_credit",
  "creator_pending_credit",
  "refund_credit",
  "settlement_paid",
]);

/** 社交绑定关系类型 */
export const RelationshipType = z.enum(["couple", "bestie"]); // 情侣 / 闺蜜
export const RelationshipStatus = z.enum(["invited", "active", "released"]);

/** 登录渠道 */
export const AuthProvider = z.enum(["phone_otp", "apple", "qq", "wechat", "guest"]);

/** 版权投诉状态机 */
export const CopyrightCaseStatus = z.enum([
  "submitted",
  "triage",
  "action_required",
  "accepted",
  "rejected",
  "appealed",
  "resolved",
]);

/** 风控限制等级（递进） */
export const RiskAction = z.enum([
  "warning",
  "purchase_limit",
  "listing_limit",
  "account_suspend",
  "device_block",
]);

// ---------------------------------------------------------------------------
// 实体
// ---------------------------------------------------------------------------

export const User = z.object({
  id: z.string(),
  nickname: z.string(),
  avatarUrl: z.string().url().optional(),
  level: z.number().int().min(1).default(1),
  isCreator: z.boolean().default(false),
  ageVerified: z.boolean().default(false),
  authProviders: z.array(AuthProvider).default([]),
});

export const Creator = z.object({
  id: z.string(),
  displayName: z.string(),
  avatarUrl: z.string().url().optional(),
  shopName: z.string(),
  model: CreatorModel,
  verified: z.boolean().default(false),
  followerCount: z.number().int().nonnegative().default(0),
  rating: z.number().min(0).max(5).optional(),
});

export const FileVariant = z.object({
  kind: FileVariantKind,
  storageKey: z.string(),
  mime: z.string(),
  bytes: z.number().int().nonnegative(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  sha256: z.string().optional(),
});

export const Product = z.object({
  id: z.string(),
  title: z.string(),
  category: ProductCategory,
  deliveryType: DeliveryType,
  status: ProductStatus,
  creatorId: z.string(),
  creatorName: z.string(),
  coverUrl: z.string(),
  priceCny: z.number().nonnegative(), // 直购价（分→元，这里用元）
  commercialAllowed: z.boolean().default(false), // 默认拒商用
  resharePaid: z.boolean().default(true), // 二传付费
  tags: z.array(z.string()).default([]),
  variants: z.array(FileVariant).default([]),
});

// 扭蛋 -------------------------------------------------------------

export const GachaItem = z.object({
  id: z.string(),
  productId: z.string(),
  name: z.string(),
  rarity: Rarity,
  /** 公示概率（0~1），后端权威 */
  rate: z.number().min(0).max(1),
  totalStock: z.number().int().nonnegative(),
  remainingStock: z.number().int().nonnegative(),
  thumbUrl: z.string(),
});

/** 池版本：发布后不可变；改概率/库存 -> 新版本 */
export const GachaPoolVersion = z.object({
  id: z.string(),
  poolId: z.string(),
  version: z.number().int().positive(),
  publishedAt: z.string(), // ISO
  items: z.array(GachaItem),
  /** 保底：每 N 抽必出稀有/隐藏 */
  pityEvery: z.number().int().positive().optional(),
  duplicatePolicy: z.string(), // 重复款处理（待定，文案先行）
});

export const GachaPool = z.object({
  id: z.string(),
  title: z.string(),
  tier: PoolTier,
  shopName: z.string(),
  creatorId: z.string(),
  coverUrl: z.string(),
  unitPrice: z.object({ amount: z.number().nonnegative(), currency: CurrencyKind }),
  status: z.enum(["scheduled", "live", "ending_soon", "ended"]),
  endsAt: z.string().optional(),
  collectedCount: z.number().int().nonnegative().default(0),
  collectionTotal: z.number().int().positive(),
  favoriteCount: z.number().int().nonnegative().default(0),
  /** 已售抽数（热销榜/已售展示用） */
  soldCount: z.number().int().nonnegative().default(0),
  /** 绑定专属池：仅情侣/闺蜜绑定后可抽 */
  boundOnly: z.boolean().default(false),
  currentVersion: GachaPoolVersion,
});

export const GachaDrawResultItem = z.object({
  itemId: z.string(),
  name: z.string(),
  rarity: Rarity,
  thumbUrl: z.string(),
  duplicate: z.boolean().default(false),
});

/** 不可篡改抽取记录 */
export const GachaDraw = z.object({
  id: z.string(),
  poolId: z.string(),
  poolVersionId: z.string(),
  userId: z.string(),
  mode: DrawMode,
  quantity: z.number().int().positive(),
  results: z.array(GachaDrawResultItem),
  probabilitySnapshotHash: z.string(), // 概率快照摘要
  seedDigest: z.string(), // 随机种子摘要
  createdAt: z.string(),
});

// 订单 / 账本 / 权益 ----------------------------------------------

export const Entitlement = z.object({
  id: z.string(),
  userId: z.string(),
  productId: z.string(),
  title: z.string(),
  deliveryType: DeliveryType,
  license: z.string(),
  thumbUrl: z.string(),
  status: z.enum(["verified", "downloadable", "downloaded", "expired"]),
  /** 溯源 ID：绑定买家+订单，嵌入交付图的隐形盲水印 */
  traceId: z.string(),
  sha256: z.string().optional(),
  acquiredAt: z.string(),
});

export const Order = z.object({
  id: z.string(),
  userId: z.string(),
  status: OrderStatus,
  channel: PaymentChannel,
  amountCny: z.number().nonnegative(),
  items: z.array(z.object({ productId: z.string(), title: z.string(), priceCny: z.number() })),
  createdAt: z.string(),
});

export const Wallet = z.object({
  userId: z.string(),
  diamonds: z.number().int().nonnegative().default(0),
  gachaTickets: z.number().int().nonnegative().default(0),
  balanceCny: z.number().nonnegative().default(0),
});

// 社交 -----------------------------------------------------------

export const Post = z.object({
  id: z.string(),
  authorId: z.string(),
  authorName: z.string(),
  authorAvatarUrl: z.string().optional(),
  text: z.string(),
  imageUrls: z.array(z.string()).default([]),
  likeCount: z.number().int().nonnegative().default(0),
  commentCount: z.number().int().nonnegative().default(0),
  createdAt: z.string(),
  feed: z.enum(["recommend", "following"]).default("recommend"),
});

export const Relationship = z.object({
  id: z.string(),
  type: RelationshipType,
  status: RelationshipStatus,
  partnerName: z.string().optional(),
  partnerAvatarUrl: z.string().optional(),
  anniversary: z.string().optional(), // ISO date
  boundPoolId: z.string().optional(),
});

// 水印坊 ---------------------------------------------------------

export const WatermarkTemplate = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(["text", "logo"]),
  previewUrl: z.string(),
  free: z.boolean().default(true),
  priceCny: z.number().nonnegative().default(0),
});

// 风控 / 版权溯源 ------------------------------------------------

export const CopyrightCase = z.object({
  id: z.string(),
  status: CopyrightCaseStatus,
  productId: z.string().optional(),
  reporterId: z.string(),
  /** 命中的溯源 ID（盲水印反查结果） */
  matchedTraceId: z.string().optional(),
  matchedUserId: z.string().optional(),
  action: RiskAction.optional(),
  createdAt: z.string(),
});

// ---------------------------------------------------------------------------
// 首页聚合（catalog/home 契约）
// ---------------------------------------------------------------------------

export const HomeFeed = z.object({
  dailyFreePoolId: z.string(),
  featuredPools: z.array(GachaPool),
  categories: z.array(z.object({ category: ProductCategory, label: z.string() })),
  directPicks: z.array(Product),
  freshCreators: z.array(Creator),
});
