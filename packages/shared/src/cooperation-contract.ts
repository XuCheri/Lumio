import { z } from "zod";
import { ArtistProfileView, MerchantProfileView } from "./supply-contract";

export const CooperationStatus = z.enum(["linked", "unlinked"]);
export const SetCooperationInput = z
  .object({
    status: CooperationStatus,
    // 0 表示尚无关联；提交后立即重试仅在版本恰好 +1 且目标状态一致时接受。
    revision: z.number().int().min(0).max(2147483646),
  })
  .strict()
  .refine((input) => input.revision !== 0 || input.status === "linked", {
    message: "不存在的关系只能新增关联",
  });
export type SetCooperationInput = z.infer<typeof SetCooperationInput>;
export const CooperationView = z.object({
  id: z.string().uuid(),
  merchantId: z.string().uuid(),
  artistId: z.string().uuid(),
  status: CooperationStatus,
  revision: z.number().int().positive(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  merchant: MerchantProfileView,
  artist: ArtistProfileView,
});
export type CooperationView = z.infer<typeof CooperationView>;
export type CooperationQuery = {
  q?: string;
  status?: z.infer<typeof CooperationStatus>;
  page?: number;
  pageSize?: number;
};
export type CooperationPage = {
  items: CooperationView[];
  total: number;
  page: number;
  pageSize: number;
};
