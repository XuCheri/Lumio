import { artistCredits, merchantView } from "./attribution";
import { itemPublication, PoolPublication } from "./publication";
import type { CatalogMerchant } from "@lumio/shared";
import type {
  CatalogCreatorDto,
  CatalogItemDto,
  CatalogPoolDto,
  CatalogProductDto,
} from "./dto";

const PRODUCT_CATEGORIES = new Set([
  "avatar",
  "wallpaper",
  "illustration",
  "couple",
  "bestie",
  "watermark",
  "watermark_flow",
  "psd",
  "live2d",
  "bundle",
]);
const DELIVERY_TYPES = new Set([
  "image",
  "watermark_pack",
  "watermark_flow",
  "psd_package",
  "live2d_package",
  "bundle",
]);

export type CatalogCreatorRecord = {
  id: string;
  displayName: string;
  shopName: string;
  avatarUrl: string | null;
  model: string;
  verified: boolean;
  followerCount: number;
  rating: number | null;
};

export type CatalogProductRecord = {
  managementStatus?: "legacy" | "draft" | "archived";
  artists?: { artist: { id: string; displayName: string } }[];
  id: string;
  title: string;
  category: string;
  deliveryType: string;
  coverUrl: string | null;
  priceCny: number | null;
  commercialAllowed: boolean;
};

export type CatalogItemRecord = {
  publication?: unknown;
  artworkUploadId?: string | null;
  id: string;
  productId: string | null;
  name: string;
  rarity: string;
  rate: number;
  totalStock: number;
  remainingStock: number;
  thumbUrl: string | null;
  product?: CatalogProductRecord | null;
};

export type CatalogVersionRecord = {
  publication?: unknown;
  id: string;
  poolId: string;
  version: number;
  publishedAt: Date;
  pityEvery: number | null;
  duplicatePolicy: string | null;
  isCurrent: boolean;
  items: CatalogItemRecord[];
};

export type CatalogPoolRecord = {
  sourceDraftId?: string | null;
  merchant?: CatalogMerchant | null;
  id: string;
  title: string;
  tier: string;
  shopName: string;
  creatorId: string | null;
  creator: CatalogCreatorRecord | null;
  coverUrl: string | null;
  unitPriceAmount: number;
  unitPriceCcy: string;
  status: string;
  endsAt: Date | null;
  collectionTotal: number;
  favoriteCount: number;
  soldCount: number;
  boundOnly: boolean;
  versions: CatalogVersionRecord[];
};

/**
 * 数据库存的是相对权重，不直接当公示概率。只有仍有库存且权重大于 0 的
 * 条目进入分母；售罄、负数、NaN 等异常权重一律按 0 输出。
 */
export function normalizeItemRates(
  items: CatalogItemRecord[],
): CatalogItemDto[] {
  const weights = items.map((item) =>
    item.remainingStock > 0 && Number.isFinite(item.rate) && item.rate > 0
      ? item.rate
      : 0,
  );
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);

  return items.map((item, index) => ({
    id: item.id,
    productId: item.productId ?? item.product?.id ?? "",
    name: item.name,
    artists: itemPublication(item)?.artists ?? artistCredits(item.product),
    rarity: item.rarity as CatalogItemDto["rarity"],
    rate: totalWeight > 0 ? weights[index]! / totalWeight : 0,
    totalStock: Math.max(0, item.totalStock),
    remainingStock: Math.max(0, item.remainingStock),
    thumbUrl: item.thumbUrl ?? item.product?.coverUrl ?? "",
  }));
}

export function mapCatalogCreator(
  creator: CatalogCreatorRecord,
): CatalogCreatorDto {
  return {
    id: creator.id,
    displayName: creator.displayName,
    ...(creator.avatarUrl ? { avatarUrl: creator.avatarUrl } : {}),
    shopName: creator.shopName,
    model: creator.model as CatalogCreatorDto["model"],
    verified: creator.verified,
    followerCount: Math.max(0, creator.followerCount),
    ...(creator.rating === null
      ? {}
      : { rating: Math.min(5, Math.max(0, creator.rating)) }),
  };
}

export function catalogItemProduct(
  item: CatalogItemRecord,
): CatalogProductRecord | null {
  const snapshot = itemPublication(item);
  if (item.publication != null && !snapshot) return null;
  if (!snapshot) return item.product ?? null;
  return {
    id: snapshot.productId,
    title: snapshot.title,
    category: snapshot.category,
    deliveryType: snapshot.deliveryType,
    coverUrl: item.thumbUrl,
    priceCny: null,
    commercialAllowed: snapshot.commercialAllowed,
    artists: snapshot.artists.map((artist) => ({ artist })),
  };
}

export function mapCatalogProduct(
  product: CatalogProductRecord,
): CatalogProductDto {
  return {
    id: product.id,
    title: product.title,
    artists: artistCredits(product),
    category: PRODUCT_CATEGORIES.has(product.category)
      ? (product.category as CatalogProductDto["category"])
      : "illustration",
    deliveryType: DELIVERY_TYPES.has(product.deliveryType)
      ? (product.deliveryType as CatalogProductDto["deliveryType"])
      : "image",
    status: "live",
    creatorId:
      artistCredits(product).length === 1 ? artistCredits(product)[0]!.id : "",
    creatorName:
      artistCredits(product)
        .map((a) => a.displayName)
        .join("、") || "署名待补录",
    coverUrl: product.coverUrl ?? "",
    priceCny: Math.max(0, product.priceCny ?? 0),
    commercialAllowed: product.commercialAllowed,
    resharePaid: true,
    tags: [],
    variants: [],
  };
}

/** 当前版本缺失时返回 null，让服务层把不完整奖池排除在公开目录外。 */
export function mapCatalogPool(pool: CatalogPoolRecord): CatalogPoolDto | null {
  const currentVersion = pool.versions
    .filter((version) => version.isCurrent)
    .sort((left, right) => right.version - left.version)[0];
  if (!currentVersion) return null;
  const parsed = PoolPublication.safeParse(currentVersion.publication);
  const publication = pool.sourceDraftId && parsed.success ? parsed.data : null;
  if (
    pool.sourceDraftId &&
    (!publication ||
      !currentVersion.items.length ||
      currentVersion.items.some((item) => !itemPublication(item)))
  )
    return null;
  if (
    !pool.sourceDraftId &&
    currentVersion.items.some(
      (item) =>
        item.product?.managementStatus &&
        item.product.managementStatus !== "legacy",
    )
  )
    return null;

  return {
    id: pool.id,
    title: publication?.title ?? pool.title,
    tier: publication?.tier ?? (pool.tier as CatalogPoolDto["tier"]),
    themes: publication?.themes ?? [],
    shopName:
      publication?.merchant.displayName ??
      pool.merchant?.displayName ??
      pool.shopName,
    merchant: publication?.merchant ?? merchantView(pool.merchant),
    artists: [
      ...new Map(
        currentVersion.items
          .flatMap(
            (item) =>
              itemPublication(item)?.artists ?? artistCredits(item.product),
          )
          .map((a) => [a.id, a]),
      ).values(),
    ],
    creatorId: pool.creatorId ?? "",
    coverUrl: pool.coverUrl ?? "",
    unitPrice: {
      amount: publication?.unitPriceAmount ?? Math.max(0, pool.unitPriceAmount),
      currency:
        publication?.currency ??
        (pool.unitPriceCcy as CatalogPoolDto["unitPrice"]["currency"]),
    },
    status: pool.status as CatalogPoolDto["status"],
    ...(pool.endsAt ? { endsAt: pool.endsAt.toISOString() } : {}),
    collectedCount: 0,
    collectionTotal: Math.max(
      1,
      pool.collectionTotal,
      currentVersion.items.length,
    ),
    favoriteCount: Math.max(0, pool.favoriteCount),
    soldCount: Math.max(0, pool.soldCount),
    boundOnly: pool.boundOnly,
    currentVersion: {
      id: currentVersion.id,
      poolId: currentVersion.poolId,
      version: currentVersion.version,
      publishedAt: currentVersion.publishedAt.toISOString(),
      items: normalizeItemRates(currentVersion.items),
      ...(currentVersion.pityEvery === null || currentVersion.pityEvery <= 0
        ? {}
        : { pityEvery: currentVersion.pityEvery }),
      duplicatePolicy: currentVersion.duplicatePolicy ?? "重复款保留并累计数量",
    },
  };
}
