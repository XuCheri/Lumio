import type {
  ProductCategory,
  Rarity,
  DrawMode,
  PoolTier,
  PaymentChannel,
  CurrencyKind,
  RelationshipType,
  CreatorModel,
  WatermarkBlendMode,
  WatermarkSlotKind,
  EntitlementKind,
} from "./types";

/** 枚举 -> 中文展示文案（前端/后台共用，避免散落硬编码） */

export const categoryLabel: Record<ProductCategory, string> = {
  avatar: "头像",
  wallpaper: "壁纸",
  illustration: "插画",
  couple: "情侣款",
  bestie: "闺蜜款",
  watermark: "水印",
  watermark_flow: "水印流程",
  psd: "PSD",
  live2d: "Live2D",
  bundle: "套装",
};

export const rarityLabel: Record<Rarity, string> = {
  normal: "常规",
  rare: "稀有",
  hidden: "隐藏款",
};

export const drawModeLabel: Record<DrawMode, string> = {
  single: "单抽",
  five: "五连",
  box: "抱盒",
};

export const drawModeQuantity: Record<DrawMode, number> = {
  single: 1,
  five: 5,
  /** 抱盒数量由当前池版本中仍有库存的款数动态计算，0 是动态数量哨兵。 */
  box: 0,
};

export const poolTierLabel: Record<PoolTier, string> = {
  daily_free: "每日免费",
  standard: "普通",
  limited: "限定",
};

export const paymentChannelLabel: Record<PaymentChannel, string> = {
  wechat_pay: "微信支付",
  alipay: "支付宝",
  apple_iap: "Apple 内购",
  android_store: "应用市场",
  wallet: "余额",
};

export const currencyLabel: Record<CurrencyKind, string> = {
  diamond: "钻石",
  gacha_ticket: "扭蛋券",
  cny: "元",
};

export const relationshipLabel: Record<RelationshipType, string> = {
  couple: "情侣",
  bestie: "闺蜜",
};

/** 创作者入驻模式 -> 店铺标识：直签自营 / 用户入驻 */
export const creatorModelLabel: Record<CreatorModel, string> = {
  direct_signed: "自营",
  user_onboarded: "入驻",
};

/** 混合模式中文（PS 同款命名） */
export const blendModeLabel: Record<WatermarkBlendMode, string> = {
  normal: "正常",
  multiply: "正片叠底",
  screen: "滤色",
  overlay: "叠加",
  darken: "变暗",
  lighten: "变亮",
  "color-dodge": "颜色减淡",
  "color-burn": "颜色加深",
  "hard-light": "强光",
  "soft-light": "柔光",
  difference: "差值",
  exclusion: "排除",
  hue: "色相",
  saturation: "饱和度",
  color: "颜色",
  luminosity: "明度",
};

/** 水印流程槽位类型中文 */
export const slotKindLabel: Record<WatermarkSlotKind, string> = {
  baseImage: "目标图",
  text: "文字",
  logoImage: "Logo 图",
  color: "颜色",
};

/** 权益类型中文 */
export const entitlementKindLabel: Record<EntitlementKind, string> = {
  perpetual_unlimited: "永久无限次",
  credit_pack: "次数包",
  membership_included: "会员随附",
};
