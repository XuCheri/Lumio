import { describe, expect, it } from "vitest";

import { compileFlow, solveFlow, DEFAULT_TEST_SIZES } from "./watermark-engine";
import type { ResolvedLayer } from "./watermark-engine";
import type { WatermarkFlow } from "./types";

// 示例流程：底图(fit_base) + 斜向平铺 ID + 右下角标文字
const flow: WatermarkFlow = {
  id: "f-demo",
  schemaVersion: 1,
  editorVersion: "1.0.0",
  status: "live",
  slots: [
    { id: "base", kind: "baseImage", label: "目标图", required: true },
    { id: "idText", kind: "text", label: "你的ID", required: false, default: "@demo" },
  ],
  standardTestSizes: DEFAULT_TEST_SIZES,
  meta: {
    sellerId: "c-1",
    sellerName: "织海",
    title: "斜纹平铺",
    coverUrl: "x",
    priceCny: 0,
    free: true,
    entitlementKind: "perpetual_unlimited",
  },
  doc: {
    schemaVersion: 1,
    canvas: {},
    layers: [
      {
        id: "l-base",
        transform: { parentAnchor: { x: 0, y: 0 }, selfAnchor: { x: 0, y: 0 }, offset: { x: 0, y: 0 }, sizeMode: "fit_base", sizeRatio: 1, rotation: 0 },
        opacity: 1,
        blendMode: "normal",
        effects: [],
        clipToBelow: false,
        locked: false,
        hidden: false,
        content: { kind: "image", assetSlotId: "base" },
      },
      {
        id: "l-tile",
        transform: { parentAnchor: { x: 0.5, y: 0.5 }, selfAnchor: { x: 0.5, y: 0.5 }, offset: { x: 0, y: 0 }, sizeMode: "fit_base", sizeRatio: 0.12, rotation: 0 },
        opacity: 0.15,
        blendMode: "normal",
        effects: [],
        clipToBelow: false,
        locked: false,
        hidden: false,
        content: {
          kind: "tile",
          unit: { kind: "text", text: "@demo", textSlotId: "idText", fontId: "sans", fontSizeRatio: 0.05, color: "#fff", letterSpacing: 0 },
          angle: -Math.PI / 6,
          gap: { x: 0.4, y: 0.3 },
          stagger: true,
        },
      },
      {
        id: "l-badge",
        transform: { parentAnchor: { x: 1, y: 1 }, selfAnchor: { x: 1, y: 1 }, offset: { x: -0.04, y: -0.04 }, sizeMode: "shorter_edge", sizeRatio: 1, rotation: 0 },
        opacity: 0.9,
        blendMode: "normal",
        effects: [],
        clipToBelow: false,
        locked: false,
        hidden: false,
        content: { kind: "text", text: "@demo", textSlotId: "idText", fontId: "sans", fontSizeRatio: 0.05, color: "#fff", letterSpacing: 0 },
      },
    ],
  },
};

const byId = (layers: ResolvedLayer[], id: string) => layers.find((l) => l.id === id)!;

describe("solveFlow 泛化", () => {
  it("底图 fit_base 铺满目标图，代入买家底图", () => {
    const r = solveFlow(flow, { base: "oss://my.jpg" }, { width: 1080, height: 1920 });
    const base = byId(r.layers, "l-base");
    expect(base.size).toEqual({ mode: "box", w: 1080, h: 1920 });
    expect(base.anchorPx).toEqual({ x: 0, y: 0 });
    expect(base.content).toEqual({ kind: "image", assetRef: "oss://my.jpg" });
  });

  it("角标锚定右下角，跨宽高比都贴角（Figma constraints）", () => {
    for (const size of [
      { width: 1000, height: 1000 },
      { width: 1080, height: 1920 },
      { width: 1920, height: 1080 },
    ]) {
      const r = solveFlow(flow, { base: "x", idText: "@me" }, size);
      const badge = byId(r.layers, "l-badge");
      const short = Math.min(size.width, size.height);
      expect(badge.anchorPx.x).toBeCloseTo(size.width - 0.04 * short);
      expect(badge.anchorPx.y).toBeCloseTo(size.height - 0.04 * short);
      expect(badge.selfAnchor).toEqual({ x: 1, y: 1 });
    }
  });

  it("字号按短边缩放（视觉一致）", () => {
    const fs = (w: number, h: number) => {
      const s = byId(solveFlow(flow, { base: "x" }, { width: w, height: h }).layers, "l-badge").size;
      return s.mode === "text" ? s.fontSizePx : NaN;
    };
    expect(fs(400, 400)).toBeCloseTo(400 * 0.05);
    expect(fs(2000, 2000)).toBeCloseTo(2000 * 0.05);
    // 竖图按短边(=宽)而非高
    expect(fs(1080, 1920)).toBeCloseTo(1080 * 0.05);
  });

  it("槽位覆盖文字，未填则回落 slot.default", () => {
    const withVal = solveFlow(flow, { base: "x", idText: "@alice" }, { width: 1000, height: 1000 });
    const c1 = byId(withVal.layers, "l-badge").content;
    expect(c1.kind === "text" && c1.lines).toEqual(["@alice"]);

    const noVal = solveFlow(flow, { base: "x" }, { width: 1000, height: 1000 });
    const c2 = byId(noVal.layers, "l-badge").content;
    expect(c2.kind === "text" && c2.lines).toEqual(["@demo"]);
  });

  it("字号 clamp 到下限，超小图不退化", () => {
    const s = byId(solveFlow(flow, { base: "x" }, { width: 80, height: 80 }, { minSizePx: 8, maxSizeRatio: 2 }).layers, "l-badge").size;
    // 80 * 0.05 = 4 → clamp 到 8
    expect(s.mode === "text" && s.fontSizePx).toBe(8);
  });

  it("平铺层铺满画布，gap 按短边换算成 px", () => {
    const r = solveFlow(flow, { base: "x" }, { width: 1000, height: 2000 });
    const tile = byId(r.layers, "l-tile");
    expect(tile.size).toEqual({ mode: "box", w: 1000, h: 2000 });
    expect(tile.content.kind).toBe("tile");
    if (tile.content.kind === "tile") {
      const short = 1000;
      expect(tile.content.gapPx).toEqual({ x: 0.4 * short, y: 0.3 * short });
      expect(tile.content.angle).toBeCloseTo(-Math.PI / 6);
    }
  });

  it("隐藏层被跳过，opacity 沿 group 累乘", () => {
    const r = solveFlow(flow, { base: "x" }, { width: 1000, height: 1000 });
    expect(r.layers.map((l) => l.id)).toEqual(["l-base", "l-tile", "l-badge"]);
    expect(byId(r.layers, "l-tile").opacity).toBeCloseTo(0.15);
  });
});

describe("compileFlow 流程编译", () => {
  const doc = {
    schemaVersion: 1 as const,
    canvas: {},
    layers: [
      {
        id: "l-base",
        name: "目标图",
        transform: { parentAnchor: { x: 0, y: 0 }, selfAnchor: { x: 0, y: 0 }, offset: { x: 0, y: 0 }, sizeMode: "fit_base" as const, sizeRatio: 1, rotation: 0 },
        opacity: 1,
        blendMode: "normal" as const,
        effects: [],
        clipToBelow: false,
        locked: true,
        hidden: false,
        content: { kind: "image" as const, assetRef: "seller.jpg" },
      },
      {
        id: "l-id",
        name: "ID",
        transform: { parentAnchor: { x: 1, y: 1 }, selfAnchor: { x: 1, y: 1 }, offset: { x: -0.04, y: -0.04 }, sizeMode: "shorter_edge" as const, sizeRatio: 1, rotation: 0 },
        opacity: 0.9,
        blendMode: "multiply" as const,
        effects: [],
        clipToBelow: false,
        locked: false,
        hidden: false,
        content: { kind: "text" as const, text: "@seller", fontId: "sans", fontSizeRatio: 0.05, color: "#fff", letterSpacing: 0 },
      },
    ],
  };
  const compiled = compileFlow(doc, { id: "f1", title: "测试流程", sellerId: "s1", sellerName: "卖家", coverUrl: "", baseLayerId: "l-base" });

  it("目标图变成 base 槽位，买家图代入", () => {
    expect(compiled.slots.some((s) => s.id === "base" && s.kind === "baseImage" && s.required)).toBe(true);
    const r = solveFlow(compiled, { base: "buyer.jpg" }, { width: 1000, height: 1000 });
    const base = r.layers.find((l) => l.id === "l-base")!;
    expect(base.content).toEqual({ kind: "image", assetRef: "buyer.jpg" });
  });

  it("文字自动绑定槽位：买家可覆盖、不填回落卖家原文；样式(混合模式)锁定", () => {
    const ts = compiled.slots.find((s) => s.kind === "text")!;
    expect(ts.default).toBe("@seller");
    const withVal = solveFlow(compiled, { base: "b.jpg", [ts.id]: "@buyer" }, { width: 1000, height: 1000 });
    const idLayer = withVal.layers.find((l) => l.id === "l-id")!;
    expect(idLayer.content.kind === "text" && idLayer.content.lines).toEqual(["@buyer"]);
    expect(idLayer.blendMode).toBe("multiply");
    const noVal = solveFlow(compiled, { base: "b.jpg" }, { width: 1000, height: 1000 });
    const idLayer2 = noVal.layers.find((l) => l.id === "l-id")!;
    expect(idLayer2.content.kind === "text" && idLayer2.content.lines).toEqual(["@seller"]);
  });

  it("doc 无目标图层时自动补 base 槽位底图层", () => {
    const textLayer = doc.layers[1]!;
    const only = compileFlow({ schemaVersion: 1, canvas: {}, layers: [textLayer] }, { id: "f2", title: "t", sellerId: "s", sellerName: "n", coverUrl: "" });
    const r = solveFlow(only, { base: "x.jpg" }, { width: 800, height: 600 });
    const first = r.layers[0]!;
    expect(first.content).toEqual({ kind: "image", assetRef: "x.jpg" });
    expect(first.size).toEqual({ mode: "box", w: 800, h: 600 });
  });
});
