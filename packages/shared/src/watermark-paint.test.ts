import { describe, expect, it } from "vitest";
import { compileFlow, solveFlow } from "./watermark-engine";
import {
  WatermarkRecipe,
  mapWatermarkAssets,
  watermarkAssetRefs,
} from "./watermark-draft-contract";
import {
  PAINT_MAX_OPERATIONS,
  PAINT_MAX_POINTS,
  PaintOperations,
  WatermarkPaintContent,
  paintUsesBase,
} from "./watermark-paint";

const paint: WatermarkPaintContent = {
  kind: "paint",
  version: 1,
  baseLayerId: "l-base",
  authoredWidth: 1200,
  authoredHeight: 800,
  operations: [
    {
      kind: "stroke",
      tool: "blur",
      alphaLock: false,
      color: "#000000",
      sizeRatio: 0.1,
      points: [
        [0.2, 0.5],
        [0.8, 0.5],
      ],
    },
  ],
};
function recipe(): WatermarkRecipe {
  const flow = compileFlow(
    { schemaVersion: 1, canvas: {}, layers: [] },
    {
      id: "paint",
      title: "绘制流程",
      sellerId: "author",
      sellerName: "作者",
      coverUrl: "",
    },
  );
  flow.doc.layers.push({
    ...flow.doc.layers[0]!,
    id: "paint-layer",
    locked: false,
    content: structuredClone(paint),
  });
  return {
    editorVersion: flow.editorVersion,
    doc: flow.doc,
    slots: flow.slots,
    standardTestSizes: [],
    canvasSize: null,
  };
}
describe("replayable painting", () => {
  it("persists commands and resolves a new base every time without retaining either image", () => {
    const value = WatermarkRecipe.parse(recipe());
    const before = JSON.stringify(value);
    for (const [base, width, height] of [
      ["first-private-input", 1200, 800],
      ["other-private-input", 800, 1200],
    ] as const) {
      const resolved = solveFlow(value, { base }, { width, height });
      expect(resolved.layers[1]!.content).toMatchObject({
        kind: "paint",
        baseAssetRef: base,
        operations: paint.operations,
      });
      expect(resolved.layers[1]!.size).toEqual({
        mode: "box",
        w: width,
        h: height,
      });
    }
    expect(JSON.stringify(value)).toBe(before);
    expect(watermarkAssetRefs(value)).toEqual([]);
  });
  it("maps legacy seeds as owned materials, including nested layers, and rejects remote or inline seeds", () => {
    const value = recipe(),
      layer = value.doc.layers.pop()!;
    const ref = "wm-asset:8664c762-02cd-4a67-8e1e-5b839129bd66";
    layer.content = { ...paint, seedAssetRef: ref };
    value.doc.layers.push({
      ...layer,
      id: "group",
      content: undefined,
      children: [layer],
    });
    expect(WatermarkRecipe.safeParse(value).success).toBe(true);
    expect(watermarkAssetRefs(value)).toEqual([ref]);
    const mapped = mapWatermarkAssets(
      value,
      () => "data:image/png;base64,AA==",
    );
    expect(watermarkAssetRefs(mapped)).toEqual(["data:image/png;base64,AA=="]);
    expect(WatermarkRecipe.safeParse(mapped).success).toBe(false);
    layer.content.seedAssetRef = "https://external.example/private.png";
    expect(WatermarkRecipe.safeParse(value).success).toBe(false);
  });
  it("rejects invented source layers, recursive sources and serialized source pixels", () => {
    for (const baseLayerId of ["missing", "paint-layer"]) {
      const value = recipe();
      value.doc.layers[1]!.content = { ...paint, baseLayerId };
      expect(WatermarkRecipe.safeParse(value).success).toBe(false);
    }
    expect(
      WatermarkPaintContent.safeParse({
        ...paint,
        baseAssetRef: "creator-image",
      }).success,
    ).toBe(false);
    expect(
      WatermarkPaintContent.safeParse({ ...paint, version: 2 }).success,
    ).toBe(false);
  });
  it("bounds total work and rejects nonfinite or off-canvas points before rendering", () => {
    const stroke = paint.operations[0]!;
    expect(
      PaintOperations.safeParse(
        Array.from({ length: PAINT_MAX_OPERATIONS + 1 }, () => ({
          kind: "clear",
        })),
      ).success,
    ).toBe(false);
    for (const points of [[[NaN, 0]], [[1.01, 0]], [[0, -0.01]], []])
      expect(PaintOperations.safeParse([{ ...stroke, points }]).success).toBe(
        false,
      );
    expect(
      PaintOperations.safeParse([
        {
          ...stroke,
          points: Array.from({ length: PAINT_MAX_POINTS }, () => [0.5, 0.5]),
        },
        stroke,
      ]).success,
    ).toBe(false);
    expect(paintUsesBase([stroke, { kind: "clear" }])).toBe(false);
    expect(paintUsesBase([{ kind: "clear" }, stroke])).toBe(true);
  });
});
