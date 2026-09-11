import { z } from "zod";

export const PAINT_MAX_OPERATIONS = 128;
export const PAINT_MAX_POINTS = 4096;
export const PAINT_BLUR_RATIO = 0.025;
const color = z.string().regex(/^#[0-9a-f]{6}([0-9a-f]{2})?$/i);
const coordinate = z.number().finite().min(0).max(1);
const size = z.number().finite().min(0.001).max(0.5);

/** Positions are fractions of the layer box; brush widths follow its shorter edge. */
export const PaintOperation = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("stroke"),
      tool: z.enum(["brush", "eraser", "blur"]),
      color,
      sizeRatio: size,
      alphaLock: z.boolean(),
      points: z
        .array(z.tuple([coordinate, coordinate]))
        .min(1)
        .max(PAINT_MAX_POINTS),
    })
    .strict(),
  z.object({ kind: z.literal("fill"), color }).strict(),
  z.object({ kind: z.literal("outline"), color, sizeRatio: size }).strict(),
  z.object({ kind: z.literal("clear") }).strict(),
]);
export type PaintOperation = z.infer<typeof PaintOperation>;
export type PaintStroke = Extract<PaintOperation, { kind: "stroke" }>;

export const PaintOperations = z
  .array(PaintOperation)
  .max(PAINT_MAX_OPERATIONS)
  .superRefine((ops, ctx) => {
    const points = ops.reduce(
      (n, op) => n + (op.kind === "stroke" ? op.points.length : 0),
      0,
    );
    if (points > PAINT_MAX_POINTS)
      ctx.addIssue({
        code: "custom",
        message: "本绘制层笔画过多，请新建绘制层",
      });
  });

/** The source image is deliberately absent: blur samples the current base at replay time. */
export const WatermarkPaintContent = z
  .object({
    kind: z.literal("paint"),
    version: z.literal(1),
    baseLayerId: z.string().min(1).max(100),
    authoredWidth: z.number().int().min(1).max(4096),
    authoredHeight: z.number().int().min(1).max(4096),
    // A legacy raster can be retained as an owned material; newly drawn strokes remain editable.
    seedAssetRef: z.string().optional(),
    operations: PaintOperations,
  })
  .strict();
export type WatermarkPaintContent = z.infer<typeof WatermarkPaintContent>;

export function paintUsesBase(operations: PaintOperation[]): boolean {
  // A clear operation also discards earlier blur dependencies.
  const lastClear = operations.map((op) => op.kind).lastIndexOf("clear");
  return operations
    .slice(lastClear + 1)
    .some((op) => op.kind === "stroke" && op.tool === "blur");
}
