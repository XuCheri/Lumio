import { describe, it, expect } from "vitest";
import { compileFlow } from "./watermark-engine";
import {
  CreateWatermarkRender,
  renderInputs,
} from "./watermark-render-contract";
import type { WatermarkRecipe } from "./watermark-draft-contract";
const id = "10000000-1000-4000-8000-100000000001";
function recipe(): WatermarkRecipe {
  const flow = compileFlow(
    { schemaVersion: 1, canvas: {}, layers: [] },
    {
      id: "test",
      title: "test",
      sellerId: "test",
      sellerName: "test",
      coverUrl: "",
    },
  );
  return {
    editorVersion: "1",
    doc: flow.doc,
    slots: [
      ...flow.slots,
      { id: "logo", label: "标记", kind: "logoImage", required: true },
      { id: "label", label: "签名", kind: "text", required: false },
    ],
    standardTestSizes: [],
    canvasSize: null,
  };
}
describe("render request boundaries", () => {
  it("accepts saved versions and private inputs, not arbitrary recipes, output dimensions or authorization", () => {
    const input = {
      id,
      draftId: id,
      draftRevision: 1,
      inputMaterialId: id,
      slotValues: { label: "本人" },
    };
    expect(CreateWatermarkRender.safeParse(input).success).toBe(true);
    for (const extra of [
      { recipe: {} },
      { userId: id },
      { entitlementId: id },
      { width: 4096 },
      { status: "succeeded" },
      { draftRevision: 0 },
    ])
      expect(
        CreateWatermarkRender.safeParse({ ...input, ...extra }).success,
      ).toBe(false);
  });
  it("requires image slots and rejects base overrides, external URLs and undeclared keys", () => {
    const flow = recipe();
    expect(() => renderInputs(flow, id, {})).toThrow("必填");
    for (const input of [
      { logo: "https://example.com/a.png" },
      { base: `wm-asset:${id}` },
      { unknown: "value" },
    ] as Record<string, string>[])
      expect(() => renderInputs(flow, id, input)).toThrow();
    const result = renderInputs(flow, id, {
      logo: `wm-asset:${id}`,
      label: "hello",
    });
    expect(result.materialIds).toEqual([id]);
    expect(result.slotValues.label).toBe("hello");
  });
});
