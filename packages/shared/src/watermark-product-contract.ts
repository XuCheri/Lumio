import { z } from "zod";
import { WatermarkReviewView } from "./watermark-review-contract";

// An internal product record prepares approved content for commerce. It does
// not carry a price, license policy, public listing, or purchase entitlement.
export const WatermarkProductStatus = z.enum(["draft", "archived"]);
export type WatermarkProductStatus = z.infer<typeof WatermarkProductStatus>;
const revision = z.number().int().min(1).max(2147483646);
const uuid = z.string().uuid();

export const CreateWatermarkProduct = z
  .object({ id: uuid, reviewId: uuid })
  .strict();
export type CreateWatermarkProduct = z.infer<typeof CreateWatermarkProduct>;
export const UpdateWatermarkProduct = z
  .object({
    requestId: uuid,
    revision,
    title: z.string().trim().min(1).max(80),
    description: z.string().trim().min(1).max(2000),
    status: WatermarkProductStatus,
  })
  .strict();
export type UpdateWatermarkProduct = z.infer<typeof UpdateWatermarkProduct>;
export const AddWatermarkProductVersion = z
  .object({
    requestId: uuid,
    revision,
    reviewId: uuid,
  })
  .strict();
export type AddWatermarkProductVersion = z.infer<
  typeof AddWatermarkProductVersion
>;

export const WatermarkProductQuery = z
  .object({
    page: z.number().int().min(1).max(100000).default(1),
    pageSize: z.number().int().min(1).max(50).default(20),
    q: z.string().trim().max(80).optional(),
    status: WatermarkProductStatus.optional(),
    draftId: uuid.optional(),
  })
  .strict();
export type WatermarkProductQuery = z.infer<typeof WatermarkProductQuery>;

export const WatermarkProductSummary = z.object({
  id: uuid,
  draftId: uuid,
  title: z.string(),
  description: z.string(),
  status: WatermarkProductStatus,
  revision,
  author: z.object({
    id: z.string(),
    nickname: z.string(),
    active: z.boolean(),
  }),
  versionCount: z.number().int().positive(),
  latestVersionId: uuid,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type WatermarkProductSummary = z.infer<typeof WatermarkProductSummary>;
export const WatermarkProductVersionSummary = z.object({
  id: uuid,
  version: revision,
  reviewId: uuid,
  sourceRevisionId: uuid,
  draftRevision: revision,
  title: z.string(),
  description: z.string(),
  createdAt: z.string().datetime(),
});
export type WatermarkProductVersionSummary = z.infer<
  typeof WatermarkProductVersionSummary
>;
export const WatermarkProductView = WatermarkProductSummary.extend({
  versions: z.array(WatermarkProductVersionSummary).min(1),
  preparationIssues: z.array(z.string()),
});
export type WatermarkProductView = z.infer<typeof WatermarkProductView>;
export const WatermarkProductVersionView =
  WatermarkProductVersionSummary.extend({
    review: WatermarkReviewView,
  });
export type WatermarkProductVersionView = z.infer<
  typeof WatermarkProductVersionView
>;
export const WatermarkProductPage = z.object({
  items: z.array(WatermarkProductSummary),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  total: z.number().int().nonnegative(),
});
export type WatermarkProductPage = z.infer<typeof WatermarkProductPage>;
export const watermarkProductStatusLabel: Record<
  WatermarkProductStatus,
  string
> = {
  draft: "筹备中",
  archived: "已归档",
};
