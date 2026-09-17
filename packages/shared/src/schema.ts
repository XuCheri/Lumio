import { ArtistCredit, CatalogMerchant } from "./attribution-contract";
import { z } from "zod";
import { WatermarkPaintContent } from "./watermark-paint";
import { ProfileAvatarUrl } from "./profile-contract";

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
  "watermark_flow", // 水印流程（可交易的自适应打水印配方）
  "psd", // PSD 分层包
  "live2d", // Live2D
  "bundle", // 套装
]);

/** 交付文件类型 */
export const DeliveryType = z.enum([
  "image",
  "watermark_pack",
  "watermark_flow", // 水印流程：应用权/次数/订阅（非文件包）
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

/** 抽法：移动端真实入口为单抽 / 五连 / 抱盒。 */
export const DrawMode = z.enum(["single", "five", "box"]);

/** 扭蛋池档位 */
export const PoolTier = z.enum(["daily_free", "standard", "limited"]); // 每日免费 / 普通付费 / 限定

/** 扭蛋池状态机 */
export const PoolStatus = z.enum(["draft", "scheduled", "live", "ending_soon", "ended"]);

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

/** 权益类型：永久无限 / 次数包 / 会员随附 */
export const EntitlementKind = z.enum([
  "perpetual_unlimited",
  "credit_pack",
  "membership_included",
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
  avatarUrl: ProfileAvatarUrl.optional(),
  bio: z.string().nullable().optional(),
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
  artists: z.array(ArtistCredit).optional(),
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
  artists: z.array(ArtistCredit).optional(),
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
  themes: z.array(z.string()).optional(),
  merchant: CatalogMerchant.nullable().optional(),
  artists: z.array(ArtistCredit).optional(),
  id: z.string(),
  title: z.string(),
  tier: PoolTier,
  shopName: z.string(),
  creatorId: z.string(),
  coverUrl: z.string(),
  unitPrice: z.object({ amount: z.number().nonnegative(), currency: CurrencyKind }),
  status: PoolStatus,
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
  artists: z.array(ArtistCredit).optional(),
  /** 本次抽取结果中的顺序（从 0 开始），用于稳定展示与审计。 */
  position: z.number().int().nonnegative(),
  itemId: z.string(),
  name: z.string(),
  rarity: Rarity,
  thumbUrl: z.string(),
  duplicate: z.boolean().default(false),
});

/** 不可篡改抽取记录 */
export const GachaDraw = z.object({
  merchant: CatalogMerchant.nullable().optional(),
  id: z.string(),
  poolId: z.string(),
  poolVersionId: z.string(),
  userId: z.string(),
  mode: DrawMode,
  quantity: z.number().int().positive(),
  /** 本次事务实际扣除的钻石 / 扭蛋券（幂等重放时保持不变）。 */
  chargedDiamonds: z.number().int().nonnegative(),
  chargedTickets: z.number().int().nonnegative(),
  results: z.array(GachaDrawResultItem),
  probabilitySnapshotHash: z.string(), // 概率快照摘要
  seedDigest: z.string(), // 随机种子摘要
  createdAt: z.string(),
});

// 订单 / 账本 / 权益 ----------------------------------------------

export const Entitlement = z.object({
  merchant: CatalogMerchant.nullable().optional(),
  artists: z.array(ArtistCredit).optional(),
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
  /** 权益类型：永久无限 / 次数包 / 会员随附（缺省=永久，兼容一次性文件交付） */
  kind: EntitlementKind.default("perpetual_unlimited"),
  /** 次数包剩余可用次数（credit_pack 时有意义） */
  remainingUses: z.number().int().nonnegative().optional(),
  expiresAt: z.string().optional(),
  /** 购买的是水印流程时指向具体流程版本 */
  flowVersionId: z.string().optional(),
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
// 水印流程（WatermarkFlow）= 卖家可交易的「自适应打水印配方」。声明式参数化图层树：
// 坐标全归一化 + 双锚点，套到买家任意尺寸/宽高比的目标图时由 solve() 纯函数重算布局。
// 详见 docs/watermark-flow-marketplace-plan.md 与 watermark-engine.ts。

/** 混合模式（W3C Compositing Level 1 全 16 种；hue/saturation/color/luminosity 为非分离混合，部分端降级） */
export const WatermarkBlendMode = z.enum([
  "normal", "multiply", "screen", "overlay",
  "darken", "lighten", "color-dodge", "color-burn",
  "hard-light", "soft-light", "difference", "exclusion",
  "hue", "saturation", "color", "luminosity",
]);

/** 尺寸基准：图层尺寸/字号/描边随目标图的哪个维度缩放（短边最稳，见方案 §3.2） */
export const SizeBasis = z.enum([
  "shorter_edge", // 短边 min(W,H)：视觉一致性默认
  "width",
  "height",
  "diagonal", // 对角线：描边/间距更均匀
  "fit_base", // 铺满整图（底图层用）
]);

/** 买家可填槽位类型 */
export const WatermarkSlotKind = z.enum(["baseImage", "text", "logoImage", "color"]);

// 归一化基元（局部）
const WmAnchor = z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) });
const WmVec2 = z.object({ x: z.number(), y: z.number() }); // 相对短边的归一化量（可正负）

// 图层样式（effects）—— 尺寸量均为「相对短边归一化」，solve() 时换算成 px
const WmStrokeEffect = z.object({
  type: z.literal("stroke"),
  color: z.string(),
  widthRatio: z.number().nonnegative(),
});
const WmDropShadowEffect = z.object({
  type: z.literal("dropShadow"),
  color: z.string(),
  dxRatio: z.number(),
  dyRatio: z.number(),
  blurRatio: z.number().nonnegative(),
});
const WmOuterGlowEffect = z.object({
  type: z.literal("outerGlow"),
  color: z.string(),
  blurRatio: z.number().nonnegative(),
});
const WmGradientFillEffect = z.object({
  type: z.literal("gradientFill"),
  stops: z.array(z.object({ offset: z.number().min(0).max(1), color: z.string() })).min(2),
  angle: z.number().default(0), // 弧度
});
const WmPatternFillEffect = z.object({
  type: z.literal("patternFill"),
  assetRef: z.string(),
  scaleRatio: z.number().positive().default(1),
});
export const WatermarkLayerEffect = z.discriminatedUnion("type", [
  WmStrokeEffect,
  WmDropShadowEffect,
  WmOuterGlowEffect,
  WmGradientFillEffect,
  WmPatternFillEffect,
]);

// 图层内容 —— 文字/图片可把「内容」绑到买家槽位（样式仍由卖家锁定）
const WmTextContent = z.object({
  kind: z.literal("text"),
  text: z.string(), // 固定文案，或槽位缺省回落值
  textSlotId: z.string().optional(), // 绑定买家填的文字槽位（有值则覆盖 text）
  lines: z.array(z.string()).optional(), // 显式断行；缺省=按 text 单行
  fontId: z.string(), // 自托管字体白名单 id
  fontSizeRatio: z.number().positive(), // 相对尺寸基准
  color: z.string(),
  letterSpacing: z.number().default(0), // 相对字号
});
const WmImageContent = z.object({
  kind: z.literal("image"),
  assetRef: z.string().optional(), // 固定素材（logo/纹理）
  assetSlotId: z.string().optional(), // 绑定买家槽位（底图/自己的 logo）
  aspectRatio: z.number().positive().optional(), // 宽/高，已知则 solve 可定 box
});
const WmShapeContent = z.object({
  kind: z.literal("shape"),
  shape: z.enum(["rect", "circle", "line", "arrow"]),
  fill: z.string().optional(),
  stroke: z.string().optional(),
});
// 栅格层：画师用画笔/橡皮画出的像素（一张 PNG）。与 image 同构，重放器当图片画。
const WmRasterContent = z.object({
  kind: z.literal("raster"),
  assetRef: z.string(), // PNG dataURL（编辑器临时）/ OSS key（生产）
  authoredWidth: z.number().int().positive(), // 作图分辨率（判放大失真/重画）
  authoredHeight: z.number().int().positive(),
  alphaLocked: z.boolean().default(false), // 保护透明度
});
const WmTileContent = z.object({
  kind: z.literal("tile"), // 平铺水印：画师防盗刚需
  unit: z.discriminatedUnion("kind", [WmTextContent, WmImageContent]),
  angle: z.number().default(-Math.PI / 6), // 默认 -30°
  gap: WmVec2, // 行列间距（相对短边）
  stagger: z.boolean().default(true), // 交错错位
});
export const WatermarkLayerContent = z.discriminatedUnion("kind", [
  WmTextContent,
  WmImageContent,
  WmShapeContent,
  WmTileContent,
  WmRasterContent,
  WatermarkPaintContent,
]);

/** 图层定位（泛化核心）：双锚点 + 相对短边偏移 + 尺寸基准 */
export const LayerTransform = z.object({
  parentAnchor: WmAnchor, // 落在目标图九宫格哪个位置
  selfAnchor: WmAnchor, // 自身哪个点对齐到该位置
  offset: WmVec2, // 相对短边的归一化边距（可正负）
  sizeMode: SizeBasis,
  sizeRatio: z.number().positive(), // 相对基准的比例
  rotation: z.number().default(0), // 弧度
});

const WatermarkLayerBase = z.object({
  id: z.string(),
  name: z.string().optional(),
  transform: LayerTransform,
  opacity: z.number().min(0).max(1).default(1),
  blendMode: WatermarkBlendMode.default("normal"),
  effects: z.array(WatermarkLayerEffect).default([]),
  clipToBelow: z.boolean().default(false), // 剪贴蒙版：裁到下方图层
  locked: z.boolean().default(false),
  hidden: z.boolean().default(false),
  content: WatermarkLayerContent.optional(), // 叶子层有 content；编组用 children
});

/** 图层（递归：children 为编组）。zod 递归需显式类型标注（输入/输出分别标注以匹配默认值）。 */
export type WatermarkLayerNode = z.infer<typeof WatermarkLayerBase> & {
  children?: WatermarkLayerNode[];
};
type WatermarkLayerInput = z.input<typeof WatermarkLayerBase> & {
  children?: WatermarkLayerInput[];
};
export const WatermarkLayer: z.ZodType<WatermarkLayerNode, z.ZodTypeDef, WatermarkLayerInput> =
  WatermarkLayerBase.extend({
    children: z.array(z.lazy(() => WatermarkLayer)).optional(),
  });

/** 水印文档：尺寸无关的声明式图层树（数组序 = z 序，底→顶） */
export const WatermarkDoc = z.object({
  schemaVersion: z.literal(1),
  canvas: z.object({ aspectRatioHint: z.number().positive().optional() }).default({}),
  layers: z.array(WatermarkLayer).default([]),
});

/** 买家可填槽位 */
export const WatermarkSlot = z.object({
  id: z.string(),
  kind: WatermarkSlotKind,
  label: z.string(),
  required: z.boolean().default(false),
  default: z.string().optional(), // 缺省回落（文字/色值/assetRef）
});

/** 上架体检用的标准尺寸 */
export const WatermarkTestSize = z.object({
  w: z.number().int().positive(),
  h: z.number().int().positive(),
  label: z.string(),
});

export const WatermarkFlowMeta = z.object({
  sellerId: z.string(),
  sellerName: z.string(),
  title: z.string(),
  coverUrl: z.string(),
  priceCny: z.number().nonnegative().default(0),
  free: z.boolean().default(false),
  entitlementKind: EntitlementKind.default("perpetual_unlimited"),
});

/** 水印流程（可交易资产）。schemaVersion 内嵌以支持读时向上迁移。 */
export const WatermarkFlow = z.object({
  id: z.string(),
  schemaVersion: z.literal(1),
  editorVersion: z.string(),
  status: ProductStatus.default("draft"),
  doc: WatermarkDoc,
  slots: z.array(WatermarkSlot).default([]),
  standardTestSizes: z.array(WatermarkTestSize).default([]),
  meta: WatermarkFlowMeta,
});

/** 商城水印模板卡（薄元数据；可指向完整流程 flowId） */
export const WatermarkTemplate = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(["text", "logo"]),
  previewUrl: z.string(),
  free: z.boolean().default(true),
  priceCny: z.number().nonnegative().default(0),
  creatorId: z.string().optional(),
  flowId: z.string().optional(),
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
  freshArtists: z.array(ArtistCredit).optional(),
  dailyFreePoolId: z.string(),
  featuredPools: z.array(GachaPool),
  categories: z.array(z.object({ category: ProductCategory, label: z.string() })),
  directPicks: z.array(Product),
  freshCreators: z.array(Creator),
});
