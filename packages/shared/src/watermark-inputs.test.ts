import { describe, expect, it } from "vitest";
import { compileFlow, solveFlow } from "./watermark-engine";
import {
  flowInputChoices,
  missingWatermarkInputs,
  type FlowInputSetting,
} from "./watermark-inputs";
import { WatermarkRecipe } from "./watermark-draft-contract";
import { renderInputs } from "./watermark-render-contract";
import type { WatermarkDoc, WatermarkLayer } from "./types";

const a = "10000000-1000-4000-8000-100000000001";
const b = "10000000-1000-4000-8000-100000000002";
const meta = {
  id: "test",
  title: "流程",
  sellerId: "test",
  sellerName: "作者",
  coverUrl: "",
};
function document(): WatermarkDoc {
  const base = compileFlow({ schemaVersion: 1, canvas: {}, layers: [] }, meta)
    .doc.layers[0]!;
  const text: WatermarkLayer = {
    ...base,
    id: "signature",
    name: "署名",
    locked: false,
    content: {
      kind: "text",
      text: "作者",
      fontId: "sans",
      fontSizeRatio: 0.08,
      color: "#ffffff",
      letterSpacing: 0,
    },
  };
  const tiled: WatermarkLayer = {
    ...text,
    id: "tile",
    name: "平铺",
    content: {
      kind: "tile",
      unit: text.content as Extract<
        NonNullable<WatermarkLayer["content"]>,
        { kind: "text" }
      >,
      gap: { x: 0.2, y: 0.2 },
      angle: 0,
      stagger: false,
    },
  };
  return {
    schemaVersion: 1,
    canvas: {},
    layers: [
      base,
      text,
      {
        ...base,
        id: "group",
        name: "组合",
        content: undefined,
        children: [
          tiled,
          {
            ...base,
            id: "logo",
            name: "标志",
            content: { kind: "image", assetRef: `wm-asset:${a}` },
          },
        ],
      },
    ],
  };
}
const settings = (
  doc: WatermarkDoc,
  saved = false,
  slots = [] as ReturnType<typeof compileFlow>["slots"],
): FlowInputSetting[] =>
  flowInputChoices(doc, slots, saved).map(
    ({ layerId, enabled, label, required }) => ({
      layerId,
      enabled,
      label,
      required,
    }),
  );
function configured() {
  const doc = document();
  const inputs = settings(doc).map((s) => ({
    ...s,
    enabled: s.layerId !== "signature",
    required: s.layerId !== "signature",
    label: s.layerId === "tile" ? "你的署名" : "你的标志",
  }));
  return compileFlow(doc, { ...meta, inputs });
}
describe("creator-defined flow inputs", () => {
  it("includes nested and tiled layers, excludes the base and leaves new images fixed", () => {
    const choices = flowInputChoices(document());
    expect(choices.map((c) => [c.layerId, c.enabled])).toEqual([
      ["signature", true],
      ["tile", true],
      ["logo", false],
    ]);
  });
  it("compiles fixed signature and required text/logo without mutating the author's document", () => {
    const doc = document();
    const before = structuredClone(doc);
    const flow = compileFlow(doc, {
      ...meta,
      inputs: settings(doc).map((s) => ({
        ...s,
        enabled: s.layerId !== "signature",
        required: true,
      })),
    });
    expect(doc).toEqual(before);
    expect(flow.slots.map((s) => [s.kind, s.required, s.default])).toEqual([
      ["baseImage", true, undefined],
      ["text", true, undefined],
      ["logoImage", true, undefined],
    ]);
    expect(flow.doc.layers[1]!.content).not.toHaveProperty(
      "textSlotId",
      expect.any(String),
    );
    expect(WatermarkRecipe.safeParse({ ...flow, doc: flow.doc }).success).toBe(
      false,
    ); // network recipe is strict
    expect(
      WatermarkRecipe.safeParse({
        editorVersion: "1",
        doc: flow.doc,
        slots: flow.slots,
        standardTestSizes: [],
        canvasSize: null,
      }).success,
    ).toBe(true);
  });
  it("reopening and resaving preserves fixed layers, names, required flags and binding ids", () => {
    const first = configured();
    const second = compileFlow(first.doc, {
      ...meta,
      slots: first.slots,
      inputs: settings(first.doc, true, first.slots),
    });
    expect(second.doc).toEqual(first.doc);
    expect(second.slots).toEqual(first.slots);
    expect(
      flowInputChoices(second.doc, second.slots, true).find(
        (c) => c.layerId === "signature",
      )?.enabled,
    ).toBe(false);
  });
  it("required text cannot be empty or whitespace and private replacement logos enter the material scope", () => {
    const flow = configured();
    const recipe = {
      editorVersion: "1",
      doc: flow.doc,
      slots: flow.slots,
      standardTestSizes: [],
      canvasSize: null,
    };
    const textId = flow.slots.find((s) => s.kind === "text")!.id;
    const logoId = flow.slots.find((s) => s.kind === "logoImage")!.id;
    for (const text of ["", "  \n\t"])
      expect(() =>
        renderInputs(recipe, b, { [textId]: text, [logoId]: `wm-asset:${b}` }),
      ).toThrow("你的署名");
    const result = renderInputs(recipe, b, {
      [textId]: "买家",
      [logoId]: `wm-asset:${b}`,
    });
    expect(result.materialIds.sort()).toEqual([a, b]);
    expect(missingWatermarkInputs(flow.slots, result.slotValues)).toEqual([]);
    const solved = solveFlow(flow, result.slotValues, {
      width: 200,
      height: 100,
    });
    expect(
      solved.layers.find((l) => l.id === "signature")?.content,
    ).toMatchObject({ text: "作者" });
    expect(solved.layers.find((l) => l.id === "tile")?.content).toMatchObject({
      unit: { text: "买家" },
    });
    expect(solved.layers.find((l) => l.id === "logo")?.content).toMatchObject({
      assetRef: `wm-asset:${b}`,
    });
  });
  it("optional inputs retain author defaults and removed layers do not leave required orphan inputs", () => {
    const first = configured();
    first.doc.layers[2]!.children!.pop();
    const next = compileFlow(first.doc, {
      ...meta,
      slots: first.slots,
      inputs: settings(first.doc, true, first.slots).map((s) => ({
        ...s,
        required: false,
      })),
    });
    expect(next.slots.some((s) => s.kind === "logoImage")).toBe(false);
    expect(next.slots.find((s) => s.kind === "text")?.default).toBe("作者");
  });
  it("can fix a logo whose image is stored only in its slot default", () => {
    const flow = configured();
    const logo = flow.doc.layers[2]!.children![1]!.content as Extract<
      NonNullable<WatermarkLayer["content"]>,
      { kind: "image" }
    >;
    logo.assetRef = undefined;
    flow.slots.find((s) => s.kind === "logoImage")!.default = `wm-asset:${a}`;
    const next = compileFlow(flow.doc, {
      ...meta,
      slots: flow.slots,
      inputs: settings(flow.doc, true, flow.slots).map((s) =>
        s.layerId === "logo" ? { ...s, enabled: false } : s,
      ),
    });
    expect(next.doc.layers[2]!.children![1]!.content).toMatchObject({
      assetRef: `wm-asset:${a}`,
      assetSlotId: undefined,
    });
  });
  it("rejects stale, duplicate and unnamed enabled configuration instead of silently losing author intent", () => {
    const doc = document(),
      inputs = settings(doc);
    for (const invalid of [
      inputs.slice(1),
      [...inputs, inputs[0]!],
      inputs.map((s) => ({ ...s, label: " " })),
    ])
      expect(() => compileFlow(doc, { ...meta, inputs: invalid })).toThrow();
  });
});
