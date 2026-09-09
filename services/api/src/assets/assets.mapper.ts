import { artistCredits } from "../catalog/attribution";
import { itemPublication } from "../catalog/publication";
import type { OwnedAssetDto } from "./dto";

export type OwnedRecord = {
  id: string;
  itemId: string;
  count: number;
  acquiredAt: Date;
  item: {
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
    product: {
      artists?: { artist: { id: string; displayName: string } }[];
      id: string;
      title: string;
      category: string;
      deliveryType: string;
      coverUrl: string | null;
      priceCny: number | null;
      commercialAllowed: boolean;
    } | null;
  };
};

export function mapOwnedAsset(owned: OwnedRecord): OwnedAssetDto {
  const product = owned.item.product;
  return {
    id: owned.id,
    itemId: owned.itemId,
    count: Math.max(1, owned.count),
    acquiredAt: owned.acquiredAt.toISOString(),
    item: {
      id: owned.item.id,
      productId: owned.item.productId ?? product?.id ?? "",
      name: owned.item.name,
      artists: itemPublication(owned.item)?.artists ?? artistCredits(product),
      rarity: owned.item.rarity as OwnedAssetDto["item"]["rarity"],
      rate:
        Number.isFinite(owned.item.rate) && owned.item.rate > 0
          ? Math.min(1, owned.item.rate)
          : 0,
      totalStock: Math.max(0, owned.item.totalStock),
      remainingStock: Math.max(0, owned.item.remainingStock),
      thumbUrl: owned.item.thumbUrl ?? product?.coverUrl ?? "",
    },
  };
}
