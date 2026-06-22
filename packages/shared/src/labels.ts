import type {
  ProductCategory,
  Rarity,
  DrawMode,
  PoolTier,
  PaymentChannel,
  CurrencyKind,
  RelationshipType,
  CreatorModel,
} from "./types";

/** 枚举 -> 中文展示文案（前端/后台共用，避免散落硬编码） */

export const categoryLabel: Record<ProductCategory, string> = {
  avatar: "头像",
  wallpaper: "壁纸",
  illustration: "插画",
  couple: "情侣款",
  bestie: "闺蜜款",
  watermark: "水印",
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
  triple: "三连",
  five: "五连",
  ten: "十连",
};

export const drawModeQuantity: Record<DrawMode, number> = {
  single: 1,
  triple: 3,
  five: 5,
  ten: 10,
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
