import {
  compileFlow,
  DEFAULT_TEST_SIZES,
  type WatermarkRecipe,
} from "@lumio/shared";

/** Synthetic test content only; never imports customer artwork or registration materials. */
export function reviewRecipe(ref?: string): WatermarkRecipe {
  const flow = compileFlow(
    { schemaVersion: 1, canvas: {}, layers: [] },
    {
      id: "test",
      title: "测试流程",
      sellerId: "test",
      sellerName: "测试作者",
      coverUrl: "",
    },
  );
  const base = flow.doc.layers[0]!;
  flow.doc.layers.push({
    ...base,
    id: "text",
    locked: false,
    name: "原创签名",
    content: {
      kind: "text",
      text: "审核版本的原创签名",
      fontId: "sans",
      fontSizeRatio: 0.08,
      color: "#ffffff",
      letterSpacing: 0,
    },
    transform: {
      ...base.transform,
      parentAnchor: { x: 0.5, y: 0.5 },
      selfAnchor: { x: 0.5, y: 0.5 },
      sizeMode: "shorter_edge",
      sizeRatio: 0.7,
    },
  });
  if (ref)
    flow.doc.layers.push({
      ...base,
      id: "image",
      locked: false,
      opacity: 0.65,
      content: { kind: "image", assetRef: ref, aspectRatio: 1.5 },
      transform: {
        ...base.transform,
        parentAnchor: { x: 0.5, y: 0.5 },
        selfAnchor: { x: 0.5, y: 0.5 },
        sizeMode: "shorter_edge",
        sizeRatio: 0.25,
        offset: { x: 0.15, y: 0.1 },
      },
    });
  const compiled = compileFlow(flow.doc, {
    id: "test",
    title: "测试流程",
    sellerId: "test",
    sellerName: "测试作者",
    coverUrl: "",
  });
  return {
    editorVersion: "1.0.0",
    doc: compiled.doc,
    slots: compiled.slots,
    standardTestSizes: DEFAULT_TEST_SIZES,
    canvasSize: null,
  };
}
