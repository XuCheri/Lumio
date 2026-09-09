import { z } from "zod";

const nullableTime = z
  .string()
  .datetime({ offset: true })
  .transform((v) => new Date(v).toISOString())
  .nullable();
export const PoolDraftItem = z
  .object({
    productId: z.string().min(1).max(100),
    rarity: z.enum(["normal", "rare", "hidden"]),
    stock: z.number().int().min(1).max(1000000),
    weightBps: z.number().int().min(1).max(10000),
  })
  .strict();

/** 可保存未准备齐的草稿。此契约本身不授予发布、扣款或交付权限。 */
export const PoolDraftConfig = z
  .object({
    merchantId: z.string().uuid().nullable(),
    tier: z.enum(["standard", "limited", "daily_free"]),
    currency: z.enum(["diamond", "gacha_ticket"]),
    unitPriceAmount: z.number().int().min(0).max(1000000).nullable(),
    startsAt: nullableTime,
    endsAt: nullableTime,
    pityEvery: z.number().int().min(1).max(1000000).nullable(),
    themes: z.array(z.string().trim().min(1).max(20)).max(10),
    items: z.array(PoolDraftItem).max(100),
    adminNotes: z.string().trim().max(2000),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      new Set(value.items.map((item) => item.productId)).size !==
      value.items.length
    )
      ctx.addIssue({
        code: "custom",
        path: ["items"],
        message: "同一作品不能重复加入草稿",
      });
    if (new Set(value.themes).size !== value.themes.length)
      ctx.addIssue({
        code: "custom",
        path: ["themes"],
        message: "题材标签不能重复",
      });
    if (value.startsAt && value.endsAt && value.startsAt >= value.endsAt)
      ctx.addIssue({
        code: "custom",
        path: ["endsAt"],
        message: "结束时间必须晚于开始时间",
      });
  });
export const PoolDraftFields = z
  .object({
    title: z.string().trim().min(1).max(80),
    config: PoolDraftConfig,
  })
  .strict();
export const CreatePoolDraftInput = PoolDraftFields.extend({
  id: z.string().uuid(),
}).strict();
export const UpdatePoolDraftInput = PoolDraftFields.extend({
  revision: z.number().int().min(1).max(2147483646),
  status: z.enum(["draft", "archived"]),
}).strict();
export type PoolDraftConfig = z.infer<typeof PoolDraftConfig>;
export type PoolDraftItem = z.infer<typeof PoolDraftItem>;
export type CreatePoolDraftInput = z.infer<typeof CreatePoolDraftInput>;
export type UpdatePoolDraftInput = z.infer<typeof UpdatePoolDraftInput>;
export type PoolDraftQuery = {
  q?: string;
  status?: "draft" | "archived";
  page?: number;
  pageSize?: number;
};
export type PoolDraftSummary = {
  id: string;
  title: string;
  status: "draft" | "archived";
  revision: number;
  itemCount: number;
  createdAt: string;
  updatedAt: string;
};
export type PoolDraftView = PoolDraftSummary & {
  publication: PoolPublicationView | null;
  config: PoolDraftConfig;
  merchantName: string | null;
  artworks: { id: string; title: string; artistNames: string[] }[];
  preparationIssues: string[];
};
export const PublishPoolInput = z
  .object({
    requestId: z.string().uuid(),
    draftRevision: z.number().int().min(1).max(2147483646),
    poolRevision: z.number().int().min(0).max(2147483646),
  })
  .strict();
export const SetPoolAvailabilityInput = z
  .object({
    poolRevision: z.number().int().min(1).max(2147483646),
    status: z.enum(["live", "ended"]),
  })
  .strict();
export type PublishPoolInput = z.infer<typeof PublishPoolInput>;
export type SetPoolAvailabilityInput = z.infer<typeof SetPoolAvailabilityInput>;
export type PoolPublicationView = {
  poolId: string;
  revision: number;
  status: "live" | "ended";
  startsAt: string | null;
  endsAt: string | null;
  versionId: string;
  version: number;
  draftRevision: number;
  publishedAt: string;
};
export type PoolPublicationHistory = {
  id: string;
  version: number;
  title: string;
  draftRevision: number;
  publishedAt: string;
  current: boolean;
  unitPriceAmount: number;
  currency: "diamond" | "gacha_ticket";
  totalStock: number;
  remainingStock: number;
}[];
export type PoolDraftPage = {
  items: PoolDraftSummary[];
  total: number;
  page: number;
  pageSize: number;
};
