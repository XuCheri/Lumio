import { z } from "zod";

export const SupplyProfileStatus = z.enum(["active", "archived"]);
export const MerchantKind = z.enum(["self_operated", "third_party"]);
export const SupplyProfileFields = z
  .object({
    displayName: z.string().trim().min(1).max(80),
    bio: z.string().trim().max(1000),
    status: SupplyProfileStatus,
  })
  .strict();
export const MerchantFields = SupplyProfileFields.extend({
  kind: MerchantKind,
});
export type SupplyProfileFields = z.infer<typeof SupplyProfileFields>;
export type MerchantFields = z.infer<typeof MerchantFields>;

// 创建 ID 由后台生成并在失败重试时复用，避免响应丢失后重复建档。
export const CreateArtistInput = SupplyProfileFields.extend({
  id: z.string().uuid(),
});
export const CreateMerchantInput = MerchantFields.extend({
  id: z.string().uuid(),
});
export const UpdateArtistInput = SupplyProfileFields.extend({
  revision: z.number().int().min(1).max(2147483646),
});
export const UpdateMerchantInput = MerchantFields.extend({
  revision: z.number().int().min(1).max(2147483646),
});
export type CreateArtistInput = z.infer<typeof CreateArtistInput>;
export type CreateMerchantInput = z.infer<typeof CreateMerchantInput>;
export type UpdateArtistInput = z.infer<typeof UpdateArtistInput>;
export type UpdateMerchantInput = z.infer<typeof UpdateMerchantInput>;

const metadata = {
  id: z.string().uuid(),
  revision: z.number().int().positive(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
};
export const ArtistProfileView = SupplyProfileFields.extend(metadata);
export const MerchantProfileView = MerchantFields.extend(metadata);
export type ArtistProfileView = z.infer<typeof ArtistProfileView>;
export type MerchantProfileView = z.infer<typeof MerchantProfileView>;
export type SupplyProfileView = ArtistProfileView | MerchantProfileView;
export type SupplyProfileType = "merchants" | "artists";
export type SupplyProfileQuery = {
  q?: string;
  status?: "active" | "archived";
  page?: number;
  pageSize?: number;
};
export type SupplyProfilePage<T = SupplyProfileView> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
};
