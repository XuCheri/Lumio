import type {
  WatermarkFlow,
  WatermarkDoc,
  WatermarkLayer,
  WatermarkLayerContent,
  WatermarkLayerEffect,
  WatermarkBlendMode,
  WatermarkSlot,
  SizeBasis,
} from "./types";
import type { WatermarkPaintContent } from "./watermark-paint";
import { configureFlowInputs, type FlowInputSetting } from "./watermark-inputs";

/**
 * 水印流程求解器（FE 预览、H5/服务端导出重放共用的唯一事实源）。
 *
 * solveFlow(flow, 买家槽位输入, 目标图尺寸) → ResolvedDoc（绝对像素布局）。
 * 纯函数、确定性：同一 flow + 同一输入 + 同一尺寸 → 同一结果，保证预览与成品一致
 * （方案 §3.4「一致性红线」）。坐标/尺寸按目标图重算（双锚点 + 短边基准 + clamp），
 * 实现「一套流程套任意尺寸/宽高比」（方案 §3）。
 *
 * 文本自然宽高由重放器测量：solve 只定字号与锚点，重放器测文本后按 selfAnchor 对齐——
 * 因为纯函数环境无字体度量能力（方案 §5.4）。
 */

/** 槽位输入：slotId -> 值（文字 / 色值 / assetRef） */
export type SlotValues = Record<string, string>;

export interface SolveOptions {
  /** 尺寸/字号下限 px，防超小缩略图退化 */
  minSizePx?: number;
  /** 尺寸/字号相对短边的上限比例，防超大图撑爆 */
  maxSizeRatio?: number;
}
const DEFAULTS: Required<SolveOptions> = { minSizePx: 8, maxSizeRatio: 2 };

export interface ResolvedDoc {
  width: number;
  height: number;
  /** 扁平化，底→顶 */
  layers: ResolvedLayer[];
}

export type ResolvedSize =
  | { mode: "box"; w: number; h: number }
  | { mode: "text"; fontSizePx: number; letterSpacingPx: number; lines: string[] };

export interface ResolvedLayer {
  id: string;
  opacity: number; // 已累乘 group
  blendMode: WatermarkBlendMode;
  clipToBelow: boolean;
  /** 铺满整个画布（fit_base/tile）：offset/sizeRatio 不参与解析，编辑器应渲染为非交互层 */
  covers: boolean;
  rotation: number;
  /** 图层要对齐到的画布点（px） */
  anchorPx: { x: number; y: number };
  /** 自身对齐点 0..1（重放器测得自然宽高后据此定左上角） */
  selfAnchor: { x: number; y: number };
  size: ResolvedSize;
  content: ResolvedContent;
  effects: ResolvedEffect[];
}

export type ResolvedContent =
  | { kind: "text"; text: string; lines: string[]; fontId: string; color: string; letterSpacing: number }
  | { kind: "image"; assetRef: string }
  | { kind: "shape"; shape: string; fill?: string; stroke?: string }
  | (WatermarkPaintContent & { baseAssetRef?: string })
  | {
      kind: "tile";
      unit: ResolvedContent; // text 或 image
      unitSize: ResolvedSize;
      angle: number;
      gapPx: { x: number; y: number };
      stagger: boolean;
    };

export type ResolvedEffect =
  | { type: "stroke"; color: string; widthPx: number }
  | { type: "dropShadow"; color: string; dxPx: number; dyPx: number; blurPx: number }
  | { type: "outerGlow"; color: string; blurPx: number }
  | { type: "gradientFill"; stops: { offset: number; color: string }[]; angle: number }
  | { type: "patternFill"; assetRef: string; scalePx: number };

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** 尺寸基准长度：图层尺寸/字号相对目标图哪个维度缩放 */
export function basisLength(mode: SizeBasis, w: number, h: number): number {
  switch (mode) {
    case "shorter_edge":
      return Math.min(w, h);
    case "width":
      return w;
    case "height":
      return h;
    case "diagonal":
      return Math.hypot(w, h);
    case "fit_base":
      return Math.min(w, h); // fit_base 单独处理，此处仅占位
  }
}

/** 默认上架体检尺寸集（1:1 / 9:16 / 16:9 / 4:1），逼卖家录制期发现泛化问题（方案 §3.4） */
export const DEFAULT_TEST_SIZES = [
  { w: 1000, h: 1000, label: "1:1" },
  { w: 1080, h: 1920, label: "9:16 竖" },
  { w: 1920, h: 1080, label: "16:9 横" },
  { w: 2000, h: 500, label: "4:1 长条" },
];

/** 合并买家输入与槽位缺省：有输入用输入，否则回落 slot.default（方案 §2.2「缺省回落」） */
function mergeSlotValues(flow: Pick<WatermarkFlow, "doc" | "slots">, inputs: SlotValues): SlotValues {
  const out: SlotValues = {};
  for (const slot of flow.slots) {
    const v = inputs[slot.id];
    if (v !== undefined && v !== "") out[slot.id] = v;
    else if (slot.default !== undefined) out[slot.id] = slot.default;
  }
  // 宽容：允许传入未在 slots 声明的键
  for (const k of Object.keys(inputs)) {
    if (out[k] === undefined && inputs[k]) out[k] = inputs[k];
  }
  return out;
}

export function solveFlow(
  flow: Pick<WatermarkFlow, "doc" | "slots">,
  inputs: SlotValues,
  target: { width: number; height: number },
  options?: SolveOptions,
): ResolvedDoc {
  return solveDoc(flow.doc, mergeSlotValues(flow, inputs), target, options);
}

/** applyFlow 语义别名：买家一键套图 */
export const applyFlow = solveFlow;

export function solveDoc(
  doc: WatermarkDoc,
  slotValues: SlotValues,
  target: { width: number; height: number },
  options?: SolveOptions,
): ResolvedDoc {
  const opt = { ...DEFAULTS, ...options };
  const layers: ResolvedLayer[] = [];
  for (const layer of doc.layers) flatten(layer, 1, "normal", slotValues, target, opt, layers);
  const sources = new Map<string, string>();
  const visit = (nodes: WatermarkLayer[]) => {
    for (const node of nodes) {
      const c = node.content;
      if (c?.kind === "image") {
        const ref = (c.assetSlotId && slotValues[c.assetSlotId]) || c.assetRef;
        if (ref) sources.set(node.id, ref);
      }
      if (node.children) visit(node.children);
    }
  };
  visit(doc.layers);
  for (const layer of layers) {
    if (layer.content.kind === "paint")
      layer.content = { ...layer.content, baseAssetRef: sources.get(layer.content.baseLayerId) };
  }
  return { width: target.width, height: target.height, layers };
}

function flatten(
  layer: WatermarkLayer,
  inheritedOpacity: number,
  inheritedBlend: ResolvedLayer["blendMode"],
  slots: SlotValues,
  target: { width: number; height: number },
  opt: Required<SolveOptions>,
  out: ResolvedLayer[],
): void {
  if (layer.hidden) return;
  const opacity = inheritedOpacity * (layer.opacity ?? 1);
  if (layer.children && layer.children.length) {
    // 编组：展平并把组的不透明度累乘、组的混合模式下传（组自身非 normal 时覆盖 normal 的子层）。
    // 组的几何变换（缩放/旋转）留后续（需嵌套坐标系）。
    const groupBlend = layer.blendMode && layer.blendMode !== "normal" ? layer.blendMode : inheritedBlend;
    for (const child of layer.children) flatten(child, opacity, groupBlend, slots, target, opt, out);
    return;
  }
  if (!layer.content) return;
  const resolved = resolveLayer(layer, opacity, slots, target, opt);
  if (resolved) {
    if ((resolved.blendMode ?? "normal") === "normal" && inheritedBlend !== "normal") resolved.blendMode = inheritedBlend;
    out.push(resolved);
  }
}

function resolveLayer(
  layer: WatermarkLayer,
  opacity: number,
  slots: SlotValues,
  target: { width: number; height: number },
  opt: Required<SolveOptions>,
): ResolvedLayer | null {
  const { width: W, height: H } = target;
  const short = Math.min(W, H);
  const t = layer.transform;
  const content = layer.content!;
  const resolvedContent = resolveContent(content, t, short, slots, opt);
  if (!resolvedContent) return null; // 素材/槽位缺失 → 优雅跳过，不出废图（方案 §3.4）

  const coversCanvas = t.sizeMode === "fit_base" || content.kind === "tile";
  const anchorPx = coversCanvas
    ? { x: 0, y: 0 }
    : { x: t.parentAnchor.x * W + t.offset.x * short, y: t.parentAnchor.y * H + t.offset.y * short };
  const selfAnchor = coversCanvas ? { x: 0, y: 0 } : { x: t.selfAnchor.x, y: t.selfAnchor.y };
  const size: ResolvedSize = coversCanvas
    ? { mode: "box", w: W, h: H }
    : resolveSize(content, t, W, H, short, resolvedContent, opt);

  return {
    id: layer.id,
    opacity,
    blendMode: layer.blendMode ?? "normal",
    clipToBelow: layer.clipToBelow ?? false,
    covers: coversCanvas,
    rotation: t.rotation ?? 0,
    anchorPx,
    selfAnchor,
    size,
    content: resolvedContent,
    effects: resolveEffects(layer.effects ?? [], short),
  };
}

function resolveSize(
  content: WatermarkLayerContent,
  t: WatermarkLayer["transform"],
  W: number,
  H: number,
  short: number,
  resolved: ResolvedContent,
  opt: Required<SolveOptions>,
): ResolvedSize {
  const maxPx = short * opt.maxSizeRatio;
  const basis = basisLength(t.sizeMode, W, H);
  if (content.kind === "text" && resolved.kind === "text") {
    const fontSizePx = clamp(basis * content.fontSizeRatio, opt.minSizePx, maxPx);
    return {
      mode: "text",
      fontSizePx,
      letterSpacingPx: (content.letterSpacing ?? 0) * fontSizePx,
      lines: resolved.lines,
    };
  }
  // image / shape：main 视为宽，高按宽高比
  const w = clamp(basis * t.sizeRatio, opt.minSizePx, maxPx);
  const ar = content.kind === "image" ? content.aspectRatio ?? 1
    : content.kind === "paint" || content.kind === "raster" ? content.authoredWidth / content.authoredHeight : 1;
  const h = ar > 0 ? w / ar : w;
  return { mode: "box", w, h };
}

function resolveLines(content: Extract<WatermarkLayerContent, { kind: "text" }>, slots: SlotValues): string[] {
  const bound = content.textSlotId ? slots[content.textSlotId] : undefined;
  if (bound !== undefined && bound !== "") return bound.split("\n");
  if (content.lines && content.lines.length) return content.lines;
  return content.text.split("\n");
}

function resolveContent(
  content: WatermarkLayerContent,
  t: WatermarkLayer["transform"],
  short: number,
  slots: SlotValues,
  opt: Required<SolveOptions>,
): ResolvedContent | null {
  switch (content.kind) {
    case "paint":
      return { ...content };
    case "text": {
      const lines = resolveLines(content, slots);
      const text = lines.join("\n");
      return { kind: "text", text, lines, fontId: content.fontId, color: content.color, letterSpacing: content.letterSpacing ?? 0 };
    }
    case "image": {
      const assetRef = content.assetSlotId && slots[content.assetSlotId] ? slots[content.assetSlotId] : content.assetRef;
      if (!assetRef) return null; // 缺素材 → 跳过
      return { kind: "image", assetRef };
    }
    case "raster": {
      // 栅格层 ≡ image：所有重放器（RN 预览 / canvas 导出 / 服务端）当图片一样 drawImage
      if (!content.assetRef) return null;
      return { kind: "image", assetRef: content.assetRef };
    }
    case "shape":
      return { kind: "shape", shape: content.shape, fill: content.fill, stroke: content.stroke };
    case "tile": {
      const unit = resolveContent(content.unit, t, short, slots, opt);
      if (!unit) return null;
      const maxPx = short * opt.maxSizeRatio;
      let unitSize: ResolvedSize;
      if (content.unit.kind === "text") {
        const fontSizePx = clamp(short * content.unit.fontSizeRatio, opt.minSizePx, maxPx);
        unitSize = {
          mode: "text",
          fontSizePx,
          letterSpacingPx: (content.unit.letterSpacing ?? 0) * fontSizePx,
          lines: unit.kind === "text" ? unit.lines : [],
        };
      } else {
        const w = clamp(short * t.sizeRatio, opt.minSizePx, maxPx);
        const ar = content.unit.aspectRatio ?? 1;
        unitSize = { mode: "box", w, h: ar > 0 ? w / ar : w };
      }
      return {
        kind: "tile",
        unit,
        unitSize,
        angle: content.angle ?? -Math.PI / 6,
        gapPx: { x: content.gap.x * short, y: content.gap.y * short },
        stagger: content.stagger ?? true,
      };
    }
  }
}

function resolveEffects(effects: WatermarkLayerEffect[], short: number): ResolvedEffect[] {
  return effects.map((e): ResolvedEffect => {
    switch (e.type) {
      case "stroke":
        return { type: "stroke", color: e.color, widthPx: e.widthRatio * short };
      case "dropShadow":
        return { type: "dropShadow", color: e.color, dxPx: e.dxRatio * short, dyPx: e.dyRatio * short, blurPx: e.blurRatio * short };
      case "outerGlow":
        return { type: "outerGlow", color: e.color, blurPx: e.blurRatio * short };
      case "gradientFill":
        return { type: "gradientFill", stops: e.stops, angle: e.angle ?? 0 };
      case "patternFill":
        return { type: "patternFill", assetRef: e.assetRef, scalePx: (e.scaleRatio ?? 1) * short };
    }
  });
}

// ---------------------------------------------------------------------------
// 流程编译：把编辑器成品 doc 固化成可套用/可交易的 WatermarkFlow（方案 §2.2）
// 卖家制作时随便调；「存为流程」时目标图变成 baseImage 槽位、文字内容变成可替换槽位，
// 其余（位置/混合/样式/图层结构）全部锁定为卖家资产。买家套用 = solveFlow 代入槽位重算。
// ---------------------------------------------------------------------------

export interface CompileFlowMeta {
  id: string;
  title: string;
  sellerId: string;
  sellerName: string;
  coverUrl: string;
  priceCny?: number;
  free?: boolean;
  /** 编辑器里作为「目标图」的图层 id；该层会绑定到买家 baseImage 槽位 */
  baseLayerId?: string;
  editorVersion?: string;
  /** Preserve authored replacement slots when reopening a private cloud draft. */
  slots?: WatermarkSlot[];
  inputs?: FlowInputSetting[];
}

export function compileFlow(
  doc: WatermarkDoc,
  meta: CompileFlowMeta,
): WatermarkFlow {
  const baseId = meta.baseLayerId ?? "l-base";
  const configured = meta.inputs
    ? configureFlowInputs(doc, meta.slots ?? [], meta.inputs, baseId)
    : undefined;
  const slots: WatermarkSlot[] = [
    { id: "base", kind: "baseImage", label: "你的图片", required: true },
    ...(configured?.slots ?? meta.slots ?? [])
      .filter((s) => s.id !== "base" && s.kind !== "baseImage")
      .map((s) => ({ ...s })),
  ];
  const seen = new Set<string>(slots.map((s) => s.id));
  let seq = 0;
  let foundBase = false;

  const bindText = <T extends { text: string; textSlotId?: string }>(
    c: T,
  ): T => {
    let id = c.textSlotId;
    if (!id) {
      do {
        id = `text-${++seq}`;
      } while (seen.has(id));
    }
    if (!seen.has(id)) {
      seen.add(id);
      const label = c.text.trim().slice(0, 10) || "文字";
      slots.push({ id, kind: "text", label, required: false, default: c.text });
    }
    const slot = slots.find((s) => s.id === id);
    if (slot?.kind === "text") slot.default = c.text;
    return { ...c, textSlotId: id };
  };

  const walk = (l: WatermarkLayer): WatermarkLayer => {
    let content = l.content;
    if (content) {
      if (l.id === baseId && content.kind === "image") {
        foundBase = true;
        content = { ...content, assetRef: undefined, assetSlotId: "base" };
      } else if (!configured && content.kind === "text") {
        content = bindText(content);
      } else if (!configured && content.kind === "tile" && content.unit.kind === "text") {
        content = { ...content, unit: bindText(content.unit) };
      }
    }
    return {
      ...l,
      content,
      locked: l.id === baseId ? true : l.locked,
      children: l.children?.map(walk),
    };
  };

  const layers = (configured?.doc ?? doc).layers.map(walk);
  if (!foundBase) {
    // doc 里没有目标图层（比如纯水印组合）：补一个绑定 base 槽位的底图层
    layers.unshift({
      id: baseId,
      name: "目标图",
      transform: {
        parentAnchor: { x: 0, y: 0 },
        selfAnchor: { x: 0, y: 0 },
        offset: { x: 0, y: 0 },
        sizeMode: "fit_base",
        sizeRatio: 1,
        rotation: 0,
      },
      opacity: 1,
      blendMode: "normal",
      effects: [],
      clipToBelow: false,
      locked: true,
      hidden: false,
      content: { kind: "image", assetSlotId: "base" },
    });
  }

  return {
    id: meta.id,
    schemaVersion: 1,
    editorVersion: meta.editorVersion ?? "1.0.0",
    status: "draft",
    doc: { schemaVersion: 1, canvas: doc.canvas ?? {}, layers },
    slots,
    standardTestSizes: DEFAULT_TEST_SIZES,
    meta: {
      sellerId: meta.sellerId,
      sellerName: meta.sellerName,
      title: meta.title,
      coverUrl: meta.coverUrl,
      priceCny: meta.priceCny ?? 0,
      free: meta.free ?? true,
      entitlementKind: "perpetual_unlimited",
    },
  };
}
