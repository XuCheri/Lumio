import { ItemPublication, PoolPublication } from "@lumio/shared";
export { ItemPublication, PoolPublication };
export function itemPublication(item: {
  publication?: unknown;
  productId?: string | null;
  artworkUploadId?: string | null;
}) {
  if (item.publication == null) return null;
  const result = ItemPublication.safeParse(item.publication);
  return result.success &&
    result.data.productId === item.productId &&
    result.data.uploadId === item.artworkUploadId
    ? result.data
    : null;
}
export function previewPath(itemId: string) {
  return `/api/catalog/items/${encodeURIComponent(itemId)}/preview`;
}
