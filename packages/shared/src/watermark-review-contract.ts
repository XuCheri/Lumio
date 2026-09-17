import { z } from "zod";
import { WatermarkRecipe } from "./watermark-draft-contract";

export const WatermarkReviewStatus = z.enum([
  "pending",
  "approved",
  "rejected",
  "withdrawn",
]);
export type WatermarkReviewStatus = z.infer<typeof WatermarkReviewStatus>;
const revision = z.number().int().min(1).max(2147483646);
export const SubmitWatermarkReview = z
  .object({
    id: z.string().uuid(),
    draftId: z.string().uuid(),
    draftRevision: revision,
    description: z.string().trim().min(1).max(2000),
  })
  .strict();
export type SubmitWatermarkReview = z.infer<typeof SubmitWatermarkReview>;
export const WithdrawWatermarkReview = z
  .object({
    requestId: z.string().uuid(),
    revision,
  })
  .strict();
export type WithdrawWatermarkReview = z.infer<typeof WithdrawWatermarkReview>;
export const DecideWatermarkReview = WithdrawWatermarkReview.extend({
  outcome: z.enum(["approved", "rejected"]),
  reason: z.string().trim().max(500),
}).refine((input) => input.outcome !== "rejected" || input.reason.length > 0, {
  message: "请填写退回原因",
  path: ["reason"],
});
export type DecideWatermarkReview = z.infer<typeof DecideWatermarkReview>;
export const WatermarkReviewQuery = z
  .object({
    page: z.number().int().min(1).max(100000).default(1),
    pageSize: z.number().int().min(1).max(50).default(20),
    status: WatermarkReviewStatus.optional(),
    q: z.string().trim().max(80).optional(),
    draftId: z.string().uuid().optional(),
  })
  .strict();
export type WatermarkReviewQuery = z.infer<typeof WatermarkReviewQuery>;
export const WatermarkReviewSummary = z.object({
  id: z.string().uuid(),
  draftId: z.string().uuid(),
  sourceRevisionId: z.string().uuid(),
  draftRevision: revision,
  title: z.string(),
  description: z.string(),
  status: WatermarkReviewStatus,
  revision,
  reason: z.string(),
  author: z.object({
    id: z.string(),
    nickname: z.string(),
    active: z.boolean(),
  }),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  decidedAt: z.string().datetime().nullable(),
});
export type WatermarkReviewSummary = z.infer<typeof WatermarkReviewSummary>;
export const WatermarkReviewView = WatermarkReviewSummary.extend({
  recipe: WatermarkRecipe,
});
export type WatermarkReviewView = z.infer<typeof WatermarkReviewView>;
export const WatermarkReviewPage = z.object({
  items: z.array(WatermarkReviewSummary),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  total: z.number().int().nonnegative(),
});
export type WatermarkReviewPage = z.infer<typeof WatermarkReviewPage>;
export const watermarkReviewStatusLabel: Record<
  z.infer<typeof WatermarkReviewStatus>,
  string
> = {
  pending: "审核中",
  approved: "内容通过 · 待上架",
  rejected: "已退回",
  withdrawn: "已撤回",
};
