import { z } from "zod";

export const HomeAdPlacement = z.enum([
  "hero",
  "promo_left",
  "promo_right",
  "promo_full",
]);
export const HomeAdStatus = z.enum(["draft", "live", "archived"]);
export const HomeAdTarget = z.enum([
  "none",
  "mall",
  "watermark",
  "membership",
  "pool",
  "artist",
  "merchant",
]);
export const homeAdPlacementLabel = {
  hero: "首页主图",
  promo_left: "推广左侧",
  promo_right: "推广右侧",
  promo_full: "通栏推广",
} as const;
export const homeAdStatusLabel = {
  draft: "草稿",
  live: "已上架",
  archived: "已下架",
} as const;
export const homeAdTargetLabel = {
  none: "仅展示",
  mall: "扭蛋商城",
  watermark: "水印坊",
  membership: "会员页",
  pool: "指定奖池",
  artist: "指定画师",
  merchant: "指定商家",
} as const;
export const homeAdVisibilityLabel = {
  draft: "草稿",
  archived: "已下架",
  scheduled: "等待开始",
  expired: "已过期",
  unavailable: "跳转目标不可用",
  visible: "展示中",
} as const;
export const isHomeAdEntityTarget = (kind: string) =>
  ["pool", "artist", "merchant"].includes(kind);
export const PublicAdImageUrl = z
  .string()
  .trim()
  .max(2048, "图片地址过长")
  .url("请填写有效的 HTTPS 图片地址")
  .refine((value) => {
    try {
      const url = new URL(value);
      return (
        url.protocol === "https:" &&
        !url.username &&
        !url.password &&
        !url.hash &&
        (!url.port || url.port === "443") &&
        /^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(
          url.hostname,
        ) &&
        !/\.(local|localhost|internal)$/i.test(url.hostname)
      );
    } catch {
      return false;
    }
  }, "请填写可公开访问的 HTTPS 图片地址");
const timestamp = z
  .string()
  .datetime({ offset: true, message: "请填写有效的日期时间" })
  .transform((value) => new Date(value).toISOString())
  .nullable();
const fields = z.object({
  title: z
    .string()
    .trim()
    .min(1, "请填写广告标题")
    .max(80, "广告标题最多 80 字"),
  subtitle: z.string().trim().max(120, "副标题最多 120 字"),
  imageUrl: PublicAdImageUrl,
  placement: HomeAdPlacement,
  sortOrder: z
    .number()
    .int("排序数字必须为整数")
    .min(0, "排序数字不能小于 0")
    .max(10000, "排序数字不能超过 10000"),
  targetKind: HomeAdTarget,
  targetId: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{1,128}$/)
    .nullable(),
  startsAt: timestamp,
  endsAt: timestamp,
});
function validate(value: z.infer<typeof fields>, ctx: z.RefinementCtx) {
  if (isHomeAdEntityTarget(value.targetKind) !== (value.targetId !== null))
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["targetId"],
      message: "请选择对应的跳转内容；普通页面不能指定内容 ID",
    });
  if (value.startsAt && value.endsAt && value.endsAt <= value.startsAt)
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["endsAt"],
      message: "结束时间必须晚于开始时间",
    });
}
export const HomeAdFields = fields.strict().superRefine(validate);
export const CreateHomeAdInput = fields
  .extend({ id: z.string().uuid() })
  .strict()
  .superRefine(validate);
export const UpdateHomeAdInput = fields
  .extend({
    revision: z.number().int().min(1).max(2147483646),
    status: HomeAdStatus,
  })
  .strict()
  .superRefine(validate);
export type CreateHomeAdInput = z.infer<typeof CreateHomeAdInput>;
export type UpdateHomeAdInput = z.infer<typeof UpdateHomeAdInput>;
export type HomeAdFields = z.infer<typeof HomeAdFields>;
export type HomeAdPlacement = z.infer<typeof HomeAdPlacement>;
export type HomeAdStatus = z.infer<typeof HomeAdStatus>;
export type HomeAdTarget = z.infer<typeof HomeAdTarget>;
export const PublicHomeAd = fields
  .pick({
    title: true,
    subtitle: true,
    imageUrl: true,
    placement: true,
    sortOrder: true,
    targetKind: true,
    targetId: true,
    endsAt: true,
  })
  .extend({ id: z.string() });
export const PublicHomeAds = z.object({
  items: z.array(PublicHomeAd),
  serverTime: z.string().datetime(),
});
export type PublicHomeAd = z.infer<typeof PublicHomeAd>;
export type PublicHomeAds = z.infer<typeof PublicHomeAds>;
export type HomeAdView = HomeAdFields & {
  id: string;
  status: HomeAdStatus;
  revision: number;
  createdAt: string;
  updatedAt: string;
  visibility: keyof typeof homeAdVisibilityLabel;
  targetLabel: string | null;
};
export type HomeAdQuery = {
  q?: string;
  placement?: HomeAdPlacement;
  status?: HomeAdStatus;
  page?: number;
  pageSize?: number;
};
export type HomeAdPage = {
  items: HomeAdView[];
  total: number;
  page: number;
  pageSize: number;
};
export type HomeAdTargetOption = {
  id: string;
  label: string;
  imageUrl: string;
};
export function homeAdHref(
  ad: Pick<PublicHomeAd, "targetKind" | "targetId">,
): string | null {
  if (ad.targetKind === "none") return null;
  if (
    ad.targetKind === "mall" ||
    ad.targetKind === "watermark" ||
    ad.targetKind === "membership"
  )
    return "/" + ad.targetKind;
  if (!ad.targetId || !/^[a-zA-Z0-9_-]{1,128}$/.test(ad.targetId)) return null;
  const segment = { pool: "pool", artist: "artist", merchant: "shop" }[
    ad.targetKind
  ];
  return segment ? `/${segment}/${encodeURIComponent(ad.targetId)}` : null;
}
