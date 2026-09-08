import { z } from "zod";

export const ArtistCredit = z.object({
  id: z.string(),
  displayName: z.string(),
});
export const CatalogMerchant = ArtistCredit.extend({
  kind: z.enum(["self_operated", "third_party"]),
});
export type ArtistCredit = z.infer<typeof ArtistCredit>;
export type CatalogMerchant = z.infer<typeof CatalogMerchant>;
const revision = z.number().int().min(1).max(2147483646);
export const SetProductArtistsInput = z
  .object({
    revision,
    artistIds: z
      .array(z.string().uuid())
      .max(20)
      .refine((ids) => new Set(ids).size === ids.length, "画师不能重复"),
  })
  .strict();
export const SetPoolMerchantInput = z
  .object({ revision, merchantId: z.string().uuid().nullable() })
  .strict();
export type SetProductArtistsInput = z.infer<typeof SetProductArtistsInput>;
export type SetPoolMerchantInput = z.infer<typeof SetPoolMerchantInput>;
export type AttributionKind = "products" | "pools";
export type AttributionQuery = {
  q?: string;
  unmapped?: "yes";
  page?: number;
  pageSize?: number;
};
export type AttributionRecord = {
  id: string;
  title: string;
  revision: number;
  artists: ArtistCredit[];
  merchant: CatalogMerchant | null;
  legacyLabel: string | null;
};
export type AttributionPage = {
  items: AttributionRecord[];
  total: number;
  page: number;
  pageSize: number;
};
