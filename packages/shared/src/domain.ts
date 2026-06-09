export type ProductCategory =
  | "avatar"
  | "wallpaper"
  | "illustration"
  | "watermark"
  | "psd"
  | "live2d"
  | "bundle";

export type DeliveryType =
  | "image"
  | "watermark_pack"
  | "psd_package"
  | "live2d_package"
  | "bundle";

export type ProductStatus =
  | "draft"
  | "submitted"
  | "approved"
  | "scheduled"
  | "live"
  | "paused"
  | "sold_out"
  | "removed";

export type FileVariantKind =
  | "preview"
  | "watermarked_preview"
  | "original"
  | "psd_package"
  | "live2d_package"
  | "license";

export type PaymentChannel =
  | "apple_iap"
  | "android_store"
  | "wechat_pay"
  | "alipay"
  | "wallet";

export type OrderStatus =
  | "pending"
  | "paid"
  | "fulfilled"
  | "cancelled"
  | "refunding"
  | "refunded"
  | "failed";

export interface Creator {
  id: string;
  displayName: string;
  avatarUrl: string;
  shopName: string;
  rating?: number;
  followerCount: number;
}

export interface FileVariant {
  id: string;
  kind: FileVariantKind;
  mimeType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  sha256: string;
}

export interface Product {
  id: string;
  title: string;
  creator: Creator;
  category: ProductCategory;
  deliveryType: DeliveryType;
  status: ProductStatus;
  priceCents: number;
  currency: "CNY";
  previewUrl: string;
  tags: string[];
  stockTotal?: number;
  stockRemaining?: number;
  licenseSummary: string;
  fileVariants: FileVariant[];
}

export interface GachaItem {
  id: string;
  productId: string;
  title: string;
  rarity: "standard" | "rare" | "secret";
  probabilityBps: number;
  stockTotal: number;
  stockRemaining: number;
  previewUrl: string;
}

export interface GachaPool {
  id: string;
  title: string;
  creator: Creator;
  version: number;
  coverUrl: string;
  pricePerDrawCents: number;
  currency: "CNY";
  singleDrawEnabled: boolean;
  tenDrawEnabled: boolean;
  publishedAt: string;
  endsAt?: string;
  probabilityDisclosure: string;
  duplicatePolicy: string;
  collectionReward?: string;
  items: GachaItem[];
}

export interface Entitlement {
  id: string;
  productId: string;
  productTitle: string;
  previewUrl: string;
  deliveryType: DeliveryType;
  grantedAt: string;
  licenseSummary: string;
  downloadableVariants: FileVariantKind[];
}

export interface Order {
  id: string;
  status: OrderStatus;
  totalCents: number;
  currency: "CNY";
  paymentChannel: PaymentChannel;
  createdAt: string;
}
