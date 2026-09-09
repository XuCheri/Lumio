import { describe, expect, it } from "vitest";
import { compileFlow, DEFAULT_TEST_SIZES } from "./watermark-engine";
import { mockWatermarkFlows } from "./mock";
import {
  SaveWatermarkDraftInput,
  WatermarkRecipe,
  mapWatermarkAssets,
  watermarkAssetRefs,
} from "./watermark-draft-contract";

const ref = "wm-asset:8664c762-02cd-4a67-8e1e-5b839129bd66";
function recipe(): WatermarkRecipe {
  const flow = compileFlow(mockWatermarkFlows[0]!.doc, {
    id: "draft",
    title: "水印",
    sellerId: "author",
    sellerName: "作者",
    coverUrl: "",
  });
  return {
    editorVersion: "1.0.0",
    doc: flow.doc,
    slots: flow.slots,
    standardTestSizes: DEFAULT_TEST_SIZES,
    canvasSize: null,
  };
}
describe("private watermark draft contract", () => {
  it("preserves groups, raster, image tiles and pattern materials without uploading the target image", () => {
    const value = recipe();
    const base = value.doc.layers[0]!;
    value.doc.layers.push({
      ...base,
      id: "group",
      content: undefined,
      children: [
        {
          ...base,
          id: "raster",
          content: {
            kind: "raster",
            assetRef: ref,
            authoredWidth: 100,
            authoredHeight: 100,
            alphaLocked: true,
          },
        },
        {
          ...base,
          id: "tile",
          effects: [{ type: "patternFill", assetRef: ref, scaleRatio: 1 }],
          content: {
            kind: "tile",
            unit: { kind: "image", assetRef: ref },
            gap: { x: 0.3, y: 0.3 },
            angle: 0,
            stagger: true,
          },
        },
      ],
    });
    value.slots.push({
      id: "logo",
      kind: "logoImage",
      required: false,
      label: "标志",
      default: ref,
    });
    expect(WatermarkRecipe.parse(value)).toEqual(value);
    expect(watermarkAssetRefs(value)).toEqual([ref]);
    const resolved = mapWatermarkAssets(
      value,
      () => "data:image/png;base64,AA==",
    );
    expect(watermarkAssetRefs(resolved)).toEqual([
      "data:image/png;base64,AA==",
    ]);
    expect(WatermarkRecipe.safeParse(resolved).success).toBe(false);
  });
  it("rejects unsafe references, missing slots, duplicate IDs, excessive depth and nonfinite geometry", () => {
    for (const invalid of [
      "https://example.com/a.png",
      "file:///etc/passwd",
      "data:image/png;base64,AA==",
      "private/master.png",
    ]) {
      const value = recipe();
      value.doc.layers.push({
        ...value.doc.layers[0]!,
        id: "logo",
        content: { kind: "image", assetRef: invalid },
      });
      expect(WatermarkRecipe.safeParse(value).success).toBe(false);
    }
    const missing = recipe();
    missing.slots = [];
    expect(WatermarkRecipe.safeParse(missing).success).toBe(false);
    const duplicate = recipe();
    duplicate.doc.layers.push(duplicate.doc.layers[0]!);
    expect(WatermarkRecipe.safeParse(duplicate).success).toBe(false);
    const deep = recipe();
    let leaf = { ...deep.doc.layers[0]!, id: "g0", content: undefined };
    for (let i = 1; i < 9; i++)
      leaf = { ...leaf, id: `g${i}`, children: [leaf] };
    deep.doc.layers.push(leaf);
    expect(WatermarkRecipe.safeParse(deep).success).toBe(false);
    const infinite = recipe();
    infinite.doc.layers[0]!.transform.rotation = Infinity;
    expect(WatermarkRecipe.safeParse(infinite).success).toBe(false);
    expect(
      SaveWatermarkDraftInput.safeParse({
        requestId: "8664c762-02cd-4a67-8e1e-5b839129bd66",
        revision: 0,
        status: "live",
        title: "x",
        recipe: recipe(),
      }).success,
    ).toBe(false);
  });
  it("reopening retains logo defaults and does not collide with an existing text slot", () => {
    const value = recipe();
    const textLayer = value.doc.layers.find(
      (l) => l.content?.kind === "text" || l.content?.kind === "tile",
    )!;
    const flow = compileFlow(value.doc, {
      id: "d",
      title: "d",
      sellerId: "u",
      sellerName: "u",
      coverUrl: "",
      slots: [
        ...value.slots,
        {
          id: "logo",
          kind: "logoImage",
          required: true,
          label: "标志",
          default: ref,
        },
      ],
    });
    expect(flow.status).toBe("draft");
    expect(flow.slots.find((s) => s.id === "logo")?.default).toBe(ref);
    expect(new Set(flow.slots.map((s) => s.id)).size).toBe(flow.slots.length);
    expect(textLayer).toBeTruthy();
  });
});
