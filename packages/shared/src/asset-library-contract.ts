import { z } from "zod";
import { ArtistCredit, CatalogMerchant } from "./attribution-contract";
export const AssetLibraryQuery = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(20),
    cursor: z.string().min(1).max(200).optional(),
    q: z.string().trim().min(1).max(80).optional(),
    rarity: z.enum(["normal", "rare", "hidden"]).optional(),
    theme: z.string().min(1).max(40).optional(),
    merchantId: z.string().min(1).max(128).optional(),
  })
  .strict();
export type AssetLibraryQuery = z.infer<typeof AssetLibraryQuery>;
export const AssetLibraryPageQuery = AssetLibraryQuery.pick({
  limit: true,
  cursor: true,
});
export type AssetLibraryPageQuery = z.infer<typeof AssetLibraryPageQuery>;
export const HistoricalAssetPool = z.object({
  id: z.string(),
  versionId: z.string(),
  version: z.number().int(),
  title: z.string().nullable(),
  themes: z.array(z.string()),
  merchant: CatalogMerchant.nullable(),
});
export type HistoricalAssetPool = z.infer<typeof HistoricalAssetPool>;
export const HistoricalAssetItem = z.object({
  title: z.string().nullable(),
  rarity: z.enum(["normal", "rare", "hidden"]).nullable(),
  artists: z.array(ArtistCredit),
  previewUrl: z.string().nullable(),
});
export const AssetLibraryItem = z.object({
  id: z.string(),
  itemId: z.string(),
  productId: z.string().nullable(),
  count: z.number().int().nonnegative(),
  latestAcquiredAt: z.string().datetime(),
  item: HistoricalAssetItem,
  pool: HistoricalAssetPool,
  historyIncomplete: z.boolean(),
});
export type AssetLibraryItem = z.infer<typeof AssetLibraryItem>;
export const AssetLibraryStats = z.object({
  uniqueItems: z.number().int().nonnegative(),
  totalCopies: z.number().int().nonnegative(),
  duplicateCopies: z.number().int().nonnegative(),
  entitlementCount: z.number().int().nonnegative(),
  drawCount: z.number().int().nonnegative(),
});
export const AssetLibraryPage = z.object({
  items: z.array(AssetLibraryItem),
  nextCursor: z.string().nullable(),
  total: z.number().int().nonnegative(),
  stats: AssetLibraryStats,
  filters: z.object({
    themes: z.array(z.string()),
    merchants: z.array(CatalogMerchant),
  }),
});
export type AssetLibraryPage = z.infer<typeof AssetLibraryPage>;
export const EntitlementLibraryItem = z.object({
  id: z.string(),
  productId: z.string(),
  title: z.string(),
  deliveryType: z.string(),
  license: z.string(),
  status: z.string(),
  kind: z.string(),
  remainingUses: z.number().int().nullable(),
  expiresAt: z.string().datetime().nullable(),
  acquiredAt: z.string().datetime(),
  permissionState: z.enum(["valid", "expired", "exhausted", "invalid"]),
  unavailableReason: z.string().nullable(),
  traceId: z.string(),
  artists: z.array(ArtistCredit),
  merchant: CatalogMerchant.nullable(),
  previewUrl: z.string().nullable(),
  sourceState: z.enum(["recorded", "unrecorded", "inconsistent"]),
  source: z
    .object({
      drawId: z.string(),
      resultId: z.string(),
      assetId: z.string().nullable(),
      itemId: z.string(),
      pool: HistoricalAssetPool,
    })
    .nullable(),
});
export type EntitlementLibraryItem = z.infer<typeof EntitlementLibraryItem>;
export const EntitlementLibraryPage = z.object({
  items: z.array(EntitlementLibraryItem),
  nextCursor: z.string().nullable(),
  total: z.number().int().nonnegative(),
});
export type EntitlementLibraryPage = z.infer<typeof EntitlementLibraryPage>;
export const AssetLibraryDetail = z.object({
  asset: AssetLibraryItem,
  entitlements: EntitlementLibraryPage,
});
export type AssetLibraryDetail = z.infer<typeof AssetLibraryDetail>;
export const DrawLibraryResult = HistoricalAssetItem.extend({
  id: z.string(),
  position: z.number().int(),
  itemId: z.string(),
  duplicate: z.boolean(),
  assetId: z.string().nullable(),
  entitlementId: z.string().nullable(),
});
export const DrawLibraryItem = z.object({
  id: z.string(),
  pool: HistoricalAssetPool,
  mode: z.enum(["single", "five", "box"]),
  quantity: z.number().int(),
  chargedDiamonds: z.number().int(),
  chargedTickets: z.number().int(),
  walletAfterDiamonds: z.number().int(),
  walletAfterTickets: z.number().int(),
  createdAt: z.string().datetime(),
  results: z.array(DrawLibraryResult),
});
export type DrawLibraryItem = z.infer<typeof DrawLibraryItem>;
export const DrawLibraryPage = z.object({
  items: z.array(DrawLibraryItem),
  nextCursor: z.string().nullable(),
  total: z.number().int().nonnegative(),
});
export type DrawLibraryPage = z.infer<typeof DrawLibraryPage>;
