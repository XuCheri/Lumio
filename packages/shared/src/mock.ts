import type {
  Creator,
  Product,
  GachaPool,
  GachaPoolVersion,
  HomeFeed,
  Post,
  Relationship,
  WatermarkTemplate,
  Entitlement,
  Wallet,
  User,
} from "./types";

/**
 * Phase 0 mock 数据 —— 字段对齐领域模型/未来 OpenAPI 契约。
 * 替换为真实后端时，只需把 mock service 换成 HTTP client，UI 不动。
 * 图片用 picsum 占位，后续替换为授权/生成的成品图。
 */

const img = (seed: string, w = 800, h = 800) =>
  `https://picsum.photos/seed/lumio-${seed}/${w}/${h}`;

export const mockUser: User = {
  id: "u-self",
  nickname: "潮汐旅人",
  avatarUrl: img("self-avatar", 200, 200),
  level: 4,
  isCreator: false,
  ageVerified: true,
  authProviders: ["phone_otp"],
};

export const mockCreators: Creator[] = [
  {
    id: "c-zhihai",
    displayName: "织海 ZHIHAI",
    avatarUrl: img("zhihai", 200, 200),
    shopName: "潮声馆",
    model: "direct_signed",
    verified: true,
    followerCount: 1842,
    rating: 4.9,
  },
  {
    id: "c-mianwu",
    displayName: "眠雾",
    avatarUrl: img("mianwu", 200, 200),
    shopName: "薄荷小径",
    model: "user_onboarded",
    verified: true,
    followerCount: 982,
    rating: 4.7,
  },
  {
    id: "c-ajing",
    displayName: "阿井",
    avatarUrl: img("ajing", 200, 200),
    shopName: "夜蝶社",
    model: "user_onboarded",
    verified: true,
    followerCount: 2410,
    rating: 4.8,
  },
];

export const mockProducts: Product[] = [
  {
    id: "p-sea-secret",
    title: "静海秘语",
    category: "avatar",
    deliveryType: "image",
    status: "live",
    creatorId: "c-mianwu",
    creatorName: "眠雾",
    coverUrl: img("sea-secret"),
    priceCny: 18,
    commercialAllowed: false,
    resharePaid: true,
    tags: ["头像", "正版原创"],
    variants: [],
  },
  {
    id: "p-tide-flower",
    title: "潮光花影",
    category: "wallpaper",
    deliveryType: "image",
    status: "live",
    creatorId: "c-zhihai",
    creatorName: "织海 ZHIHAI",
    coverUrl: img("tide-flower"),
    priceCny: 28,
    commercialAllowed: false,
    resharePaid: true,
    tags: ["壁纸", "原图交付"],
    variants: [],
  },
  {
    id: "p-night-butterfly",
    title: "白夜蝶语",
    category: "illustration",
    deliveryType: "psd_package",
    status: "live",
    creatorId: "c-ajing",
    creatorName: "阿井",
    coverUrl: img("night-butterfly"),
    priceCny: 36,
    commercialAllowed: false,
    resharePaid: true,
    tags: ["插画", "链上存证"],
    variants: [],
  },
  {
    id: "p-couple-moon",
    title: "月下双生·情侣套",
    category: "couple",
    deliveryType: "bundle",
    status: "live",
    creatorId: "c-zhihai",
    creatorName: "织海 ZHIHAI",
    coverUrl: img("couple-moon"),
    priceCny: 46,
    commercialAllowed: false,
    resharePaid: true,
    tags: ["情侣款", "双人头像"],
    variants: [],
  },
];

function poolVersion(poolId: string): GachaPoolVersion {
  return {
    id: `${poolId}-v1`,
    poolId,
    version: 1,
    publishedAt: "2026-06-10T00:00:00Z",
    pityEvery: 50,
    duplicatePolicy: "重复款可换 6 枚光屑，或补差价全收集（最终策略待定）",
    items: [
      {
        id: `${poolId}-i1`,
        productId: "p-sea-secret",
        name: "夜游头像 A",
        rarity: "normal",
        rate: 0.18,
        totalStock: 300,
        remainingStock: 284,
        thumbUrl: img("sea-secret", 240, 240),
      },
      {
        id: `${poolId}-i2`,
        productId: "p-tide-flower",
        name: "水镜壁纸",
        rarity: "rare",
        rate: 0.12,
        totalStock: 140,
        remainingStock: 126,
        thumbUrl: img("tide-flower", 240, 240),
      },
      {
        id: `${poolId}-i3`,
        productId: "p-night-butterfly",
        name: "荧光隐藏款",
        rarity: "hidden",
        rate: 0.012,
        totalStock: 20,
        remainingStock: 18,
        thumbUrl: img("night-butterfly", 240, 240),
      },
    ],
  };
}

export const mockPools: GachaPool[] = [
  {
    id: "pool-tidelight",
    title: "潮光之盒",
    tier: "limited",
    shopName: "潮声馆",
    creatorId: "c-zhihai",
    coverUrl: img("pool-tidelight", 1200, 800),
    unitPrice: { amount: 12, currency: "diamond" },
    status: "live",
    endsAt: "2026-06-18T22:00:00Z",
    collectedCount: 23,
    collectionTotal: 60,
    favoriteCount: 1820,
    boundOnly: false,
    currentVersion: poolVersion("pool-tidelight"),
  },
  {
    id: "pool-mint-candy",
    title: "花影软糖机",
    tier: "standard",
    shopName: "薄荷小径",
    creatorId: "c-mianwu",
    coverUrl: img("pool-mint", 1200, 800),
    unitPrice: { amount: 9, currency: "diamond" },
    status: "live",
    collectedCount: 11,
    collectionTotal: 40,
    favoriteCount: 982,
    boundOnly: false,
    currentVersion: poolVersion("pool-mint-candy"),
  },
  {
    id: "pool-starsand",
    title: "星砂蝴蝶柜",
    tier: "limited",
    shopName: "夜蝶社",
    creatorId: "c-ajing",
    coverUrl: img("pool-starsand", 1200, 800),
    unitPrice: { amount: 16, currency: "diamond" },
    status: "ending_soon",
    endsAt: "2026-06-18T22:00:00Z",
    collectedCount: 31,
    collectionTotal: 72,
    favoriteCount: 2410,
    boundOnly: false,
    currentVersion: poolVersion("pool-starsand"),
  },
  {
    id: "pool-couple-bound",
    title: "双生纪念·绑定专属池",
    tier: "limited",
    shopName: "潮声馆",
    creatorId: "c-zhihai",
    coverUrl: img("pool-couple", 1200, 800),
    unitPrice: { amount: 0, currency: "gacha_ticket" },
    status: "live",
    collectedCount: 2,
    collectionTotal: 12,
    favoriteCount: 640,
    boundOnly: true,
    currentVersion: poolVersion("pool-couple-bound"),
  },
];

export const mockDailyFreePool: GachaPool = {
  id: "pool-daily-free",
  title: "每日免费扭蛋",
  tier: "daily_free",
  shopName: "光与水官方",
  creatorId: "c-zhihai",
  coverUrl: img("pool-daily", 1200, 800),
  unitPrice: { amount: 0, currency: "gacha_ticket" },
  status: "live",
  collectedCount: 0,
  collectionTotal: 30,
  favoriteCount: 0,
  boundOnly: false,
  currentVersion: poolVersion("pool-daily-free"),
};

export const mockHomeFeed: HomeFeed = {
  dailyFreePoolId: mockDailyFreePool.id,
  featuredPools: mockPools,
  categories: [
    { category: "avatar", label: "头像" },
    { category: "wallpaper", label: "壁纸" },
    { category: "couple", label: "情侣款" },
    { category: "bestie", label: "闺蜜款" },
    { category: "illustration", label: "插画" },
    { category: "live2d", label: "Live2D" },
  ],
  directPicks: mockProducts,
  freshCreators: mockCreators,
};

export const mockPosts: Post[] = [
  {
    id: "post-1",
    authorId: "c-zhihai",
    authorName: "织海 ZHIHAI",
    authorAvatarUrl: img("zhihai", 200, 200),
    text: "潮光之盒新增两款隐藏，今晚十点上新～ 概率已在池子页公开。",
    imageUrls: [img("post-tide", 900, 600)],
    likeCount: 326,
    commentCount: 48,
    createdAt: "2026-06-20T13:00:00Z",
    feed: "recommend",
  },
  {
    id: "post-2",
    authorId: "u-rei",
    authorName: "Reirei",
    authorAvatarUrl: img("rei", 200, 200),
    text: "和闺蜜绑定后抽到了双生纪念头像，太好看了！",
    imageUrls: [img("post-couple", 900, 600), img("post-couple2", 900, 600)],
    likeCount: 158,
    commentCount: 22,
    createdAt: "2026-06-20T09:20:00Z",
    feed: "following",
  },
];

export const mockRelationship: Relationship = {
  id: "rel-1",
  type: "couple",
  status: "active",
  partnerName: "晚来",
  partnerAvatarUrl: img("partner", 200, 200),
  anniversary: "2025-12-24",
  boundPoolId: "pool-couple-bound",
};

export const mockWatermarkTemplates: WatermarkTemplate[] = [
  { id: "wm-1", name: "潮汐细体", kind: "text", previewUrl: img("wm-tide", 400, 400), free: true, priceCny: 0 },
  { id: "wm-2", name: "光屑斜纹", kind: "text", previewUrl: img("wm-shine", 400, 400), free: true, priceCny: 0 },
  { id: "wm-3", name: "馆主 LOGO 印", kind: "logo", previewUrl: img("wm-logo", 400, 400), free: false, priceCny: 6 },
  { id: "wm-4", name: "星砂浮签", kind: "logo", previewUrl: img("wm-star", 400, 400), free: false, priceCny: 12 },
];

export const mockEntitlements: Entitlement[] = [
  {
    id: "ent-1",
    userId: "u-self",
    productId: "p-sea-secret",
    title: "薄荷玻璃头像",
    deliveryType: "image",
    license: "个人头像授权",
    thumbUrl: img("sea-secret", 240, 240),
    status: "verified",
    traceId: "TRC-7F3A-9C21",
    sha256: "9f86d0818...",
    acquiredAt: "2026-06-19T18:20:00Z",
  },
  {
    id: "ent-2",
    userId: "u-self",
    productId: "p-night-butterfly",
    title: "月潮少女 PSD",
    deliveryType: "psd_package",
    license: "个人使用，不可二传",
    thumbUrl: img("night-butterfly", 240, 240),
    status: "downloadable",
    traceId: "TRC-2B88-41D0",
    acquiredAt: "2026-06-18T22:14:00Z",
  },
];

export const mockWallet: Wallet = {
  userId: "u-self",
  diamonds: 268,
  gachaTickets: 3,
  balanceCny: 0,
};
