import { z } from "zod";
import { WatermarkPaintContent } from "./watermark-paint";
import {
  SizeBasis,
  WatermarkBlendMode,
  type WatermarkLayerNode,
} from "./schema";

export const WATERMARK_ASSET_MAX_BYTES = 8 * 1024 * 1024;
export const WATERMARK_ASSET_MAX_SIDE = 4096;
export const WATERMARK_MAX_LAYERS = 120;
export const WATERMARK_MAX_ASSETS = 32;
export const WatermarkAssetRef = z
  .string()
  .regex(
    /^wm-asset:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
  );
const id = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-zA-Z0-9_-]+$/)
  .refine(
    (value) => !["__proto__", "constructor", "prototype"].includes(value),
    "标识使用了保留名称",
  );
const scalar = z.number().finite().min(-16).max(16);
const ratio = z.number().finite().positive().max(16);
const angle = z.number().finite().min(-10000).max(10000);
const color = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-zA-Z0-9#().,%+\-\s]+$/);
const vector = z.object({ x: scalar, y: scalar }).strict();
const anchor = z
  .object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) })
  .strict();
const text = z
  .object({
    kind: z.literal("text"),
    text: z.string().max(2000),
    textSlotId: id.optional(),
    lines: z.array(z.string().max(2000)).max(100).optional(),
    fontId: z.enum(["sans", "serif", "round"]),
    fontSizeRatio: ratio,
    color,
    letterSpacing: scalar.default(0),
  })
  .strict();
const image = z
  .object({
    kind: z.literal("image"),
    assetRef: WatermarkAssetRef.optional(),
    assetSlotId: id.optional(),
    aspectRatio: z.number().finite().positive().max(4096).optional(),
  })
  .strict();
const content = z.discriminatedUnion("kind", [
  text,
  image,
  WatermarkPaintContent.extend({ baseLayerId: id, seedAssetRef: WatermarkAssetRef.optional() }),
  z
    .object({
      kind: z.literal("shape"),
      shape: z.enum(["rect", "circle", "line", "arrow"]),
      fill: color.optional(),
      stroke: color.optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("raster"),
      assetRef: WatermarkAssetRef,
      authoredWidth: z.number().int().min(1).max(4096),
      authoredHeight: z.number().int().min(1).max(4096),
      alphaLocked: z.boolean().default(false),
    })
    .strict(),
  z
    .object({
      kind: z.literal("tile"),
      unit: z.discriminatedUnion("kind", [text, image]),
      angle: angle.default(-Math.PI / 6),
      gap: vector,
      stagger: z.boolean().default(true),
    })
    .strict(),
]);
const effects = z
  .array(
    z.discriminatedUnion("type", [
      z
        .object({
          type: z.literal("stroke"),
          color,
          widthRatio: z.number().min(0).max(1),
        })
        .strict(),
      z
        .object({
          type: z.literal("dropShadow"),
          color,
          dxRatio: scalar,
          dyRatio: scalar,
          blurRatio: z.number().min(0).max(1),
        })
        .strict(),
      z
        .object({
          type: z.literal("outerGlow"),
          color,
          blurRatio: z.number().min(0).max(1),
        })
        .strict(),
      z
        .object({
          type: z.literal("gradientFill"),
          stops: z
            .array(
              z.object({ offset: z.number().min(0).max(1), color }).strict(),
            )
            .min(2)
            .max(32),
          angle: angle.default(0),
        })
        .strict(),
      z
        .object({
          type: z.literal("patternFill"),
          assetRef: WatermarkAssetRef,
          scaleRatio: ratio.default(1),
        })
        .strict(),
    ]),
  )
  .max(16)
  .default([]);

// Build a finite schema tree: deeply nested input never reaches an unbounded lazy parser.
function layerSchema(
  depth: number,
): z.ZodType<WatermarkLayerNode, z.ZodTypeDef, unknown> {
  return z
    .object({
      id,
      name: z.string().max(100).optional(),
      transform: z
        .object({
          parentAnchor: anchor,
          selfAnchor: anchor,
          offset: vector,
          sizeMode: SizeBasis,
          sizeRatio: ratio,
          rotation: angle.default(0),
        })
        .strict(),
      opacity: z.number().min(0).max(1).default(1),
      blendMode: WatermarkBlendMode.default("normal"),
      effects,
      clipToBelow: z.boolean().default(false),
      locked: z.boolean().default(false),
      hidden: z.boolean().default(false),
      content: content.optional(),
      children:
        depth > 1
          ? z
              .array(layerSchema(depth - 1))
              .max(WATERMARK_MAX_LAYERS)
              .optional()
          : z.array(z.never()).max(0).optional(),
    })
    .strict();
}
const recipeObject = z
  .object({
    editorVersion: z.string().min(1).max(32),
    doc: z
      .object({
        schemaVersion: z.literal(1),
        canvas: z
          .object({
            aspectRatioHint: z
              .number()
              .finite()
              .positive()
              .max(4096)
              .optional(),
          })
          .strict()
          .default({}),
        layers: z.array(layerSchema(8)).min(1).max(WATERMARK_MAX_LAYERS),
      })
      .strict(),
    slots: z
      .array(
        z
          .object({
            id,
            kind: z.enum(["baseImage", "text", "logoImage", "color"]),
            label: z.string().max(100),
            required: z.boolean().default(false),
            default: z.string().max(2000).optional(),
          })
          .strict(),
      )
      .max(120),
    standardTestSizes: z
      .array(
        z
          .object({
            w: z.number().int().min(1).max(4096),
            h: z.number().int().min(1).max(4096),
            label: z.string().max(100),
          })
          .strict(),
      )
      .max(12),
    canvasSize: z
      .object({
        w: z.number().int().min(1).max(12000),
        h: z.number().int().min(1).max(12000),
      })
      .strict()
      .nullable(),
  })
  .strict();
export type WatermarkRecipe = z.infer<typeof recipeObject>;

/** Visit only declared image references, never arbitrary text/URL-looking strings. */
export function mapWatermarkAssets<
  T extends Pick<WatermarkRecipe, "doc" | "slots">,
>(recipe: T, map: (ref: string) => string): T {
  const imageContent = (
    c: WatermarkLayerNode["content"],
  ): WatermarkLayerNode["content"] => {
    if (!c) return c;
    if (c.kind === "image")
      return { ...c, ...(c.assetRef ? { assetRef: map(c.assetRef) } : {}) };
    if (c.kind === "raster") return { ...c, assetRef: map(c.assetRef) };
    if (c.kind === "paint" && c.seedAssetRef)
      return { ...c, seedAssetRef: map(c.seedAssetRef) };
    if (c.kind === "tile" && c.unit.kind === "image")
      return { ...c, unit: imageContent(c.unit) as typeof c.unit };
    return c;
  };
  const walk = (l: WatermarkLayerNode): WatermarkLayerNode => ({
    ...l,
    content: imageContent(l.content),
    effects: l.effects.map((e) =>
      e.type === "patternFill" ? { ...e, assetRef: map(e.assetRef) } : e,
    ),
    ...(l.children ? { children: l.children.map(walk) } : {}),
  });
  return {
    ...recipe,
    doc: { ...recipe.doc, layers: recipe.doc.layers.map(walk) },
    slots: recipe.slots.map((s) =>
      (s.kind === "baseImage" || s.kind === "logoImage") && s.default
        ? { ...s, default: map(s.default) }
        : s,
    ),
  };
}
export function watermarkAssetRefs(
  recipe: Pick<WatermarkRecipe, "doc" | "slots">,
): string[] {
  const refs = new Set<string>();
  mapWatermarkAssets(recipe, (ref) => {
    refs.add(ref);
    return ref;
  });
  return [...refs].sort();
}

export const WatermarkRecipe = recipeObject.superRefine((recipe, ctx) => {
  const issue = (message: string) => ctx.addIssue({ code: "custom", message });
  const layers: WatermarkLayerNode[] = [...recipe.doc.layers];
  for (let n = 0; n < layers.length; n++) {
    if (layers.length > WATERMARK_MAX_LAYERS) {
      issue("最多保存 120 个图层");
      return;
    }
    layers.push(...(layers[n]!.children ?? []));
  }
  if (new Set(layers.map((l) => l.id)).size !== layers.length)
    issue("图层标识不能重复");
  const slots = new Map(recipe.slots.map((s) => [s.id, s]));
  if (slots.size !== recipe.slots.length) issue("槽位标识不能重复");
  const bases = recipe.slots.filter((s) => s.kind === "baseImage");
  if (
    bases.length !== 1 ||
    bases[0]?.id !== "base" ||
    !bases[0]?.required ||
    bases[0]?.default !== undefined
  )
    issue("需保留一个不含原图的必填 base 图片槽位");
  for (const slot of recipe.slots) {
    if (
      slot.kind === "logoImage" &&
      slot.default &&
      !WatermarkAssetRef.safeParse(slot.default).success
    )
      issue("Logo 默认值必须引用私有素材");
    if (
      slot.kind === "color" &&
      slot.default &&
      !color.safeParse(slot.default).success
    )
      issue("颜色默认值无效");
  }
  let baseCount = 0;
  for (const layer of layers) {
    const c =
      layer.content?.kind === "tile" ? layer.content.unit : layer.content;
    if (
      c?.kind === "text" &&
      c.textSlotId &&
      slots.get(c.textSlotId)?.kind !== "text"
    )
      issue("文字槽位不存在或类型不符");
    if (c?.kind === "image" && c.assetSlotId) {
      const kind = slots.get(c.assetSlotId)?.kind;
      if (kind !== "baseImage" && kind !== "logoImage")
        issue("图片槽位不存在或类型不符");
      if (kind === "baseImage") {
        baseCount++;
        if (c.assetRef || layer.content?.kind !== "image")
          issue("目标图槽位不能包含原图或用于平铺");
      }
    }
  }
  if (baseCount !== 1) issue("流程需包含且仅包含一个目标图图层");
  for (const layer of layers) {
    if (layer.content?.kind !== "paint") continue;
    const baseId = layer.content.baseLayerId;
    const base = layers.find((candidate) => candidate.id === baseId);
    if (base?.content?.kind !== "image" || base.content.assetSlotId !== "base")
      issue("绘制操作必须引用流程的目标图图层");
  }
  if (watermarkAssetRefs(recipe).length > WATERMARK_MAX_ASSETS)
    issue("每个流程最多引用 32 张素材");
  if (recipe.canvasSize && recipe.canvasSize.w * recipe.canvasSize.h > 40000000)
    issue("画布不能超过 4000 万像素");
  if (JSON.stringify(recipe).length > 150000)
    issue("流程内容过大，请减少图层、笔画或文字");
});
export const WatermarkDraftFields = z
  .object({
    title: z.string().trim().min(1).max(80),
    status: z.enum(["draft", "archived"]),
    recipe: WatermarkRecipe,
  })
  .strict();
export const SaveWatermarkDraftInput = WatermarkDraftFields.extend({
  requestId: z.string().uuid(),
  revision: z.number().int().min(0).max(2147483646),
}).strict();
export type SaveWatermarkDraftInput = z.infer<typeof SaveWatermarkDraftInput>;
export const WatermarkDraftSummary = z.object({
  id: z.string().uuid(),
  title: z.string(),
  status: z.enum(["draft", "archived"]),
  revision: z.number().int().min(1),
  layerCount: z.number().int(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type WatermarkDraftSummary = z.infer<typeof WatermarkDraftSummary>;
export const WatermarkDraftView = WatermarkDraftSummary.extend({
  recipe: WatermarkRecipe,
});
export type WatermarkDraftView = z.infer<typeof WatermarkDraftView>;
export const WatermarkDraftPage = z.object({
  items: z.array(WatermarkDraftSummary),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
});
export const WatermarkMaterialView = z.object({
  id: z.string().uuid(),
  ref: WatermarkAssetRef,
  mime: z.literal("image/webp"),
  bytes: z.number().int().positive(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
});
export type WatermarkMaterialView = z.infer<typeof WatermarkMaterialView>;
