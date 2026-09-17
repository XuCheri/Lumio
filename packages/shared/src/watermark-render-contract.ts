import { z } from "zod";
import { missingWatermarkInputs } from "./watermark-inputs";
import {
  WatermarkRecipe,
  watermarkAssetRefs,
} from "./watermark-draft-contract";

export const RENDER_MAX_OUTPUT_BYTES = 20 * 1024 * 1024;
export const RENDER_MAX_ATTEMPTS = 3;
export const RenderStatus = z.enum([
  "queued",
  "running",
  "succeeded",
  "failed",
  "cancelled",
]);
export type RenderStatus = z.infer<typeof RenderStatus>;
export const RenderErrorCode = z.enum([
  "renderer_failed",
  "render_timeout",
  "input_unavailable",
  "output_invalid",
  "storage_unavailable",
  "attempts_exhausted",
  "capacity_exceeded",
]);
export type RenderErrorCode = z.infer<typeof RenderErrorCode>;
export const renderErrorLabel: Record<RenderErrorCode, string> = {
  renderer_failed: "出图未完成，请重试",
  render_timeout: "出图超时，请减少复杂图层后重试",
  input_unavailable: "流程或输入素材暂不可用",
  output_invalid: "成品格式、尺寸或大小不符合要求",
  storage_unavailable: "成品存储暂不可用，请稍后重试",
  attempts_exhausted: "执行服务中断，自动重试次数已用完",
  capacity_exceeded: "成品空间已达到当前上限",
};
export const renderStatusLabel: Record<RenderStatus, string> = {
  queued: "排队中",
  running: "正在出图",
  succeeded: "已完成",
  failed: "出图失败",
  cancelled: "已取消",
};
const revision = z.number().int().min(1).max(2147483646);
const slots = z
  .record(z.string().min(1).max(100), z.string().max(2000))
  .refine((v) => Object.keys(v).length <= 120, "替换内容过多");
export const CreateWatermarkRender = z
  .object({
    id: z.string().uuid(),
    draftId: z.string().uuid(),
    draftRevision: revision,
    inputMaterialId: z.string().uuid(),
    slotValues: slots.default({}),
  })
  .strict();
export type CreateWatermarkRender = z.infer<typeof CreateWatermarkRender>;
export const ChangeWatermarkRender = z
  .object({ requestId: z.string().uuid(), revision })
  .strict();
export type ChangeWatermarkRender = z.infer<typeof ChangeWatermarkRender>;
export const WatermarkRenderQuery = z
  .object({
    page: z.number().int().min(1).max(100000).default(1),
    pageSize: z.number().int().min(1).max(50).default(20),
    status: RenderStatus.optional(),
  })
  .strict();
export type WatermarkRenderQuery = z.infer<typeof WatermarkRenderQuery>;
export const WatermarkRenderSourceProduct = z.object({
  id: z.string().uuid(),
  versionId: z.string().uuid(),
  version: revision,
  title: z.string(),
});
export type WatermarkRenderSourceProduct = z.infer<
  typeof WatermarkRenderSourceProduct
>;
export const WatermarkRenderSummary = z.object({
  sourceProduct: WatermarkRenderSourceProduct.nullable().default(null),
  id: z.string().uuid(),
  draftId: z.string().uuid(),
  draftRevision: revision,
  title: z.string(),
  author: z.object({
    id: z.string(),
    nickname: z.string(),
    active: z.boolean(),
  }),
  status: RenderStatus,
  revision,
  attempts: z.number().int().nonnegative(),
  retries: z.number().int().nonnegative(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  resultBytes: z.number().int().positive().nullable(),
  errorCode: z.union([RenderErrorCode, z.literal("")]),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  completedAt: z.string().datetime().nullable(),
});
export type WatermarkRenderSummary = z.infer<typeof WatermarkRenderSummary>;
export const WatermarkRenderPage = z.object({
  items: z.array(WatermarkRenderSummary),
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int().nonnegative(),
});
export type WatermarkRenderPage = z.infer<typeof WatermarkRenderPage>;
export const WatermarkRenderClaim = z.object({
  id: z.string().uuid(),
  leaseToken: z.string().uuid(),
  leaseUntil: z.string().datetime(),
  recipe: WatermarkRecipe,
  slotValues: slots,
  width: z.number().int().min(1).max(4096),
  height: z.number().int().min(1).max(4096),
  materials: z
    .array(
      z.object({
        id: z.string().uuid(),
        bytes: z
          .number()
          .int()
          .positive()
          .max(8 * 1024 * 1024),
        sha256: z.string().regex(/^[a-f0-9]{64}$/),
      }),
    )
    .max(65),
});
export type WatermarkRenderClaim = z.infer<typeof WatermarkRenderClaim>;

/** Validate substitutable fields before persisting a job. Never accepts arbitrary URLs or object keys. */
export function renderInputs(
  recipe: WatermarkRecipe,
  inputMaterialId: string,
  input: Record<string, string>,
) {
  const values: Record<string, string> = Object.assign(Object.create(null), {
    base: `wm-asset:${inputMaterialId}`,
  });
  const byId = new Map(recipe.slots.map((s) => [s.id, s]));
  const asset = z
    .string()
    .regex(
      /^wm-asset:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  for (const [key, value] of Object.entries(input)) {
    const slot = byId.get(key);
    if (!slot || slot.kind === "baseImage")
      throw new Error("替换内容包含未知槽位或底图覆盖");
    if (slot.kind === "logoImage" && value && !asset.safeParse(value).success)
      throw new Error("替换图片必须使用私有素材");
    if (
      slot.kind === "color" &&
      value &&
      !/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value)
    )
      throw new Error("替换颜色格式无效");
    if (value) values[key] = value;
  }
  const refs = new Set(watermarkAssetRefs(recipe));
  refs.add(values.base!);
  const missing = missingWatermarkInputs(recipe.slots, values);
  if (missing.length) throw new Error(`请填写必填内容：${missing.join("、")}`);
  for (const slot of recipe.slots) {
    const value = values[slot.id] ?? slot.default;
    if (slot.kind === "logoImage" && value) {
      if (!asset.safeParse(value).success) throw new Error("替换图片无效");
      refs.add(value);
    }
  }
  return {
    slotValues: values,
    materialIds: [...refs].map((ref) => ref.slice(9)),
  };
}
