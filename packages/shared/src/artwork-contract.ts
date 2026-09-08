import { z } from "zod";
import type { ArtistCredit } from "./attribution-contract";

export const ImageProductCategory = z.enum([
  "avatar",
  "wallpaper",
  "illustration",
  "couple",
  "bestie",
]);
export const ArtworkStatus = z.enum(["legacy", "draft", "archived"]);
export const artworkStatusLabel = {
  legacy: "历史作品",
  draft: "草稿",
  archived: "已归档",
} as const;
export const ArtworkFields = z.object({
  title: z.string().trim().min(1).max(80),
  category: ImageProductCategory,
  adminNotes: z.string().trim().max(2000),
});
export const CreateArtworkInput = ArtworkFields.extend({
  id: z.string().uuid(),
}).strict();
export const UpdateArtworkInput = ArtworkFields.extend({
  revision: z.number().int().min(1).max(2147483646),
  status: z.enum(["draft", "archived"]),
}).strict();
export type CreateArtworkInput = z.infer<typeof CreateArtworkInput>;
export type UpdateArtworkInput = z.infer<typeof UpdateArtworkInput>;
export type ArtworkStatus = z.infer<typeof ArtworkStatus>;
export type ArtworkQuery = {
  q?: string;
  status?: ArtworkStatus;
  page?: number;
  pageSize?: number;
};
export type ArtworkView = {
  id: string;
  title: string;
  category: string;
  deliveryType: string;
  adminNotes: string;
  status: ArtworkStatus;
  revision: number;
  artists: ArtistCredit[];
  attributionRevision: number;
  fileCount: number;
  poolItemCount: number;
  entitlementCount: number;
  editable: boolean;
  blockedReason: string | null;
  createdAt: string;
  updatedAt: string;
};
export type ArtworkPage = {
  items: ArtworkView[];
  total: number;
  page: number;
  pageSize: number;
};
