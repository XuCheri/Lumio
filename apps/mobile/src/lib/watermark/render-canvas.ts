import {
  solveDoc,
  solveFlow,
  type WatermarkFlow,
  type ResolvedContent,
  type ResolvedDoc,
  type ResolvedEffect,
  type ResolvedLayer,
  type ResolvedSize,
  type SlotValues,
  type WatermarkBlendMode,
  type WatermarkDoc,
} from "@lumio/shared";

import { fontFamily } from "@/lib/watermark/fonts";

/**
 * H5 Canvas2D 重放器：消费 solve() 产出的 ResolvedDoc → 像素。
 *
 * 仅用于 Web（用到 document / HTMLCanvasElement / Image）。原生端导出走服务端 worker
 * 或 view-shot（见 docs/watermark-flow-marketplace-plan.md §四）。模块顶层无 DOM 副作用，
 * 原生 bundle 可安全 import，只要不在原生运行时调用导出函数即可。
 *
 * 预览与导出共用同一 solve + 同一重放逻辑，从根上保证「所见即所得」。
 */

/** iOS ≤17 单 canvas 面积上限（16,777,216 px）。按面积而非长边限制（核查确认）。 */
export const MAX_CANVAS_AREA = 16_777_216;

const isWeb = () => typeof document !== "undefined";

/** CSS 混合模式 → Canvas globalCompositeOperation（normal 例外，其余同名） */
function toCompositeOp(mode: WatermarkBlendMode): GlobalCompositeOperation {
  return mode === "normal" ? "source-over" : (mode as GlobalCompositeOperation);
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous"; // 允许跨源图参与导出（服务器需给 CORS 头）
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`图片加载失败: ${src}`));
    img.src = src;
  });
}

/** 收集 doc 里所有需要预加载的图片 assetRef（含 tile 内的图片单元） */
function collectAssetRefs(doc: ResolvedDoc): string[] {
  const refs = new Set<string>();
  const visit = (c: ResolvedContent) => {
    if (c.kind === "image") refs.add(c.assetRef);
    else if (c.kind === "tile") visit(c.unit);
  };
  for (const l of doc.layers) visit(l.content);
  return [...refs];
}

async function preloadImages(refs: string[]): Promise<Map<string, HTMLImageElement>> {
  const map = new Map<string, HTMLImageElement>();
  await Promise.all(
    refs.map(async (ref) => {
      try {
        map.set(ref, await loadImage(ref));
      } catch {
        /* 缺图优雅跳过，不阻断整张导出 */
      }
    }),
  );
  return map;
}

// --- 尺寸测量 -------------------------------------------------------------

interface Box {
  w: number;
  h: number;
}

function textBox(ctx: CanvasRenderingContext2D, size: Extract<ResolvedSize, { mode: "text" }>): Box {
  let w = 0;
  for (const line of size.lines) w = Math.max(w, ctx.measureText(line).width);
  const lineHeight = size.fontSizePx * 1.25;
  return { w, h: lineHeight * Math.max(1, size.lines.length) };
}

/** 结算内容在自身坐标系里的包围盒（用于按 selfAnchor 定位）。
 *  图片一律尊重 solve 的 box（与预览一致），比例差异由 drawContent 的 cover 裁剪处理——
 *  审查 bug：之前按 naturalWidth 重算高度，与预览端策略相反导致预览≠导出。 */
function contentBox(ctx: CanvasRenderingContext2D, content: ResolvedContent, size: ResolvedSize, images: Map<string, HTMLImageElement>): Box {
  if (size.mode === "box") return { w: size.w, h: size.h };
  applyTextFont(ctx, content, size);
  return textBox(ctx, size);
}

function applyTextFont(ctx: CanvasRenderingContext2D, content: ResolvedContent, size: ResolvedSize): void {
  if (content.kind !== "text" || size.mode !== "text") return;
  ctx.font = `600 ${size.fontSizePx}px ${fontFamily(content.fontId)}`;
  try {
    ctx.letterSpacing = `${size.letterSpacingPx}px`;
  } catch {
    /* 老浏览器不支持 letterSpacing */
  }
}

// --- 绘制 -----------------------------------------------------------------

/** 把 effects 里的 shadow/glow 预设到 ctx，返回文字描边配置 */
function primeEffects(ctx: CanvasRenderingContext2D, effects: ResolvedEffect[]): { strokeColor?: string; strokeWidthPx?: number } {
  let stroke: { strokeColor?: string; strokeWidthPx?: number } = {};
  for (const e of effects) {
    if (e.type === "dropShadow") {
      ctx.shadowColor = e.color;
      ctx.shadowOffsetX = e.dxPx;
      ctx.shadowOffsetY = e.dyPx;
      ctx.shadowBlur = e.blurPx;
    } else if (e.type === "outerGlow") {
      ctx.shadowColor = e.color;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
      ctx.shadowBlur = e.blurPx;
    } else if (e.type === "stroke") {
      stroke = { strokeColor: e.color, strokeWidthPx: e.widthPx };
    }
  }
  return stroke;
}

/** 在自身坐标系原点(左上)绘制一段内容 */
function drawContent(
  ctx: CanvasRenderingContext2D,
  content: ResolvedContent,
  size: ResolvedSize,
  box: Box,
  images: Map<string, HTMLImageElement>,
  effects: ResolvedEffect[],
): void {
  const stroke = primeEffects(ctx, effects);
  switch (content.kind) {
    case "image": {
      const img = images.get(content.assetRef);
      if (!img) return;
      // cover 裁剪（与预览端 expo-image contentFit="cover" 一致）：比例不合时裁边不拉伸
      const nw = img.naturalWidth || box.w;
      const nh = img.naturalHeight || box.h;
      const scale = Math.max(box.w / nw, box.h / nh);
      const sw = box.w / scale;
      const sh = box.h / scale;
      ctx.drawImage(img, (nw - sw) / 2, (nh - sh) / 2, sw, sh, 0, 0, box.w, box.h);
      return;
    }
    case "text": {
      if (size.mode !== "text") return;
      applyTextFont(ctx, content, size);
      ctx.textBaseline = "top";
      ctx.textAlign = "left";
      const lineHeight = size.fontSizePx * 1.25;
      size.lines.forEach((line, i) => {
        const y = i * lineHeight;
        if (stroke.strokeColor && stroke.strokeWidthPx) {
          ctx.lineWidth = stroke.strokeWidthPx;
          ctx.strokeStyle = stroke.strokeColor;
          ctx.lineJoin = "round";
          ctx.strokeText(line, 0, y);
        }
        ctx.fillStyle = content.color;
        ctx.fillText(line, 0, y);
      });
      return;
    }
    case "shape": {
      ctx.fillStyle = content.fill ?? "transparent";
      ctx.strokeStyle = content.stroke ?? "transparent";
      ctx.lineWidth = 2; // 与预览端 borderWidth 2 对齐（之前默认 1px 导致预览≠导出）
      if (content.shape === "rect") {
        if (content.fill) ctx.fillRect(0, 0, box.w, box.h);
        if (content.stroke) ctx.strokeRect(0, 0, box.w, box.h);
      } else if (content.shape === "circle") {
        ctx.beginPath();
        ctx.ellipse(box.w / 2, box.h / 2, box.w / 2, box.h / 2, 0, 0, Math.PI * 2);
        if (content.fill) ctx.fill();
        if (content.stroke) ctx.stroke();
      } else {
        // line / arrow：简化为一条线
        ctx.beginPath();
        ctx.moveTo(0, box.h / 2);
        ctx.lineTo(box.w, box.h / 2);
        ctx.lineWidth = Math.max(1, box.h);
        if (content.stroke) ctx.stroke();
      }
      return;
    }
    case "tile":
      // tile 由 drawLayer 特殊处理
      return;
  }
}

function drawTile(ctx: CanvasRenderingContext2D, layer: ResolvedLayer, W: number, H: number, images: Map<string, HTMLImageElement>): void {
  if (layer.content.kind !== "tile") return;
  const { unit, unitSize, angle, gapPx, stagger } = layer.content;
  const box = contentBox(ctx, unit, unitSize, images);
  const stepX = box.w + gapPx.x;
  const stepY = box.h + gapPx.y;
  if (stepX <= 0 || stepY <= 0) return;
  const diag = Math.hypot(W, H);
  ctx.save();
  ctx.globalAlpha = layer.opacity;
  ctx.globalCompositeOperation = toCompositeOp(layer.blendMode);
  ctx.translate(W / 2, H / 2);
  ctx.rotate(angle);
  let row = 0;
  for (let y = -diag; y <= diag; y += stepY, row++) {
    const offX = stagger && row % 2 !== 0 ? stepX / 2 : 0;
    for (let x = -diag + offX; x <= diag; x += stepX) {
      ctx.save();
      ctx.translate(x - box.w / 2, y - box.h / 2);
      drawContent(ctx, unit, unitSize, box, images, []);
      ctx.restore();
    }
  }
  ctx.restore();
}

function drawLayer(ctx: CanvasRenderingContext2D, layer: ResolvedLayer, W: number, H: number, images: Map<string, HTMLImageElement>): void {
  if (layer.content.kind === "tile") {
    drawTile(ctx, layer, W, H, images);
    return;
  }
  const box = contentBox(ctx, layer.content, layer.size, images);
  ctx.save();
  ctx.globalAlpha = layer.opacity;
  ctx.globalCompositeOperation = toCompositeOp(layer.blendMode);
  // 绕盒中心旋转（与 RN 预览 transform rotate 默认锚点一致；之前绕 selfAnchor 转导致角标类图层预览≠导出）
  const cx = layer.anchorPx.x - layer.selfAnchor.x * box.w + box.w / 2;
  const cy = layer.anchorPx.y - layer.selfAnchor.y * box.h + box.h / 2;
  ctx.translate(cx, cy);
  if (layer.rotation) ctx.rotate(layer.rotation);
  ctx.translate(-box.w / 2, -box.h / 2);
  drawContent(ctx, layer.content, layer.size, box, images, layer.effects);
  ctx.restore();
}

function offscreen(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  return ctx ? { canvas: c, ctx } : null;
}

/** 把已 solve 的 ResolvedDoc 画进一个新离屏 canvas（预加载所需图片，支持剪贴蒙版） */
export async function renderResolvedToCanvas(doc: ResolvedDoc): Promise<HTMLCanvasElement> {
  if (!isWeb()) throw new Error("Canvas 重放器仅支持 Web");
  const images = await preloadImages(collectAssetRefs(doc));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(doc.width);
  canvas.height = Math.round(doc.height);
  const W = canvas.width;
  const H = canvas.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法获取 2D 上下文");
  const layers = doc.layers;
  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i];
    if (layer.clipToBelow && i > 0) {
      // 剪贴蒙版：本层只显示在下一层的不透明像素内（PS 剪贴蒙版语义）
      const mask = offscreen(W, H);
      const lay = offscreen(W, H);
      if (mask && lay) {
        drawLayer(mask.ctx, layers[i - 1], W, H, images);
        drawLayer(lay.ctx, layer, W, H, images);
        lay.ctx.globalCompositeOperation = "destination-in";
        lay.ctx.drawImage(mask.canvas, 0, 0);
        ctx.drawImage(lay.canvas, 0, 0);
        continue;
      }
    }
    drawLayer(ctx, layer, W, H, images);
  }
  return canvas;
}

/** 把某剪贴层「被下层 alpha 裁剪后」单独烘焙成透明 PNG dataURL（预览端精确剪贴用；仅 Web） */
export async function bakeClippedLayerToDataURL(
  doc: WatermarkDoc,
  belowId: string,
  layerId: string,
  target: { width: number; height: number },
): Promise<string> {
  if (!isWeb()) throw new Error("剪贴预览仅支持 Web");
  const size = capTargetSize(target.width, target.height);
  const idset = new Set([belowId, layerId]);
  const filtered: WatermarkDoc = { ...doc, layers: doc.layers.filter((l) => idset.has(l.id)) };
  const resolved = solveDoc(filtered, {}, size);
  const below = resolved.layers.find((l) => l.id === belowId);
  const lay = resolved.layers.find((l) => l.id === layerId);
  const layC = offscreen(size.width, size.height);
  const maskC = offscreen(size.width, size.height);
  if (!below || !lay || !layC || !maskC) return "";
  const images = await preloadImages(collectAssetRefs(resolved));
  drawLayer(maskC.ctx, below, size.width, size.height, images);
  drawLayer(layC.ctx, lay, size.width, size.height, images);
  layC.ctx.globalCompositeOperation = "destination-in";
  layC.ctx.drawImage(maskC.canvas, 0, 0);
  return layC.canvas.toDataURL("image/png");
}

/** 把 doc 里指定图层单独烘焙成一张 PNG dataURL（合并图层用；仅 Web） */
export async function bakeLayersToDataURL(doc: WatermarkDoc, layerIds: string[], target: { width: number; height: number }): Promise<string> {
  if (!isWeb()) throw new Error("合并仅支持 Web");
  const size = capTargetSize(target.width, target.height);
  const idset = new Set(layerIds);
  const filtered: WatermarkDoc = { ...doc, layers: doc.layers.filter((l) => idset.has(l.id)) };
  const resolved = solveDoc(filtered, {}, size);
  const canvas = await renderResolvedToCanvas(resolved);
  const url = canvas.toDataURL("image/png");
  canvas.width = 1;
  canvas.height = 1;
  return url;
}

/** 面积上限保护：超过 MAX_CANVAS_AREA 时等比缩小目标尺寸 */
export function capTargetSize(width: number, height: number, maxArea = MAX_CANVAS_AREA): { width: number; height: number } {
  const area = width * height;
  if (area <= maxArea) return { width: Math.round(width), height: Math.round(height) };
  const scale = Math.sqrt(maxArea / area);
  return { width: Math.floor(width * scale), height: Math.floor(height * scale) };
}

export interface ExportResult {
  blob: Blob;
  width: number;
  height: number;
}

/** 高清导出：solve(doc, 目标尺寸) → 重放 → PNG blob。目标尺寸自动做面积上限保护。 */
export async function exportDocToBlob(
  doc: WatermarkDoc,
  slotValues: SlotValues,
  targetSize: { width: number; height: number },
  opts?: { type?: "image/png" | "image/jpeg"; quality?: number; maxArea?: number },
): Promise<ExportResult> {
  if (!isWeb()) throw new Error("Canvas 导出仅支持 Web");
  const size = capTargetSize(targetSize.width, targetSize.height, opts?.maxArea);
  const resolved = solveDoc(doc, slotValues, size);
  const canvas = await renderResolvedToCanvas(resolved);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("导出失败（可能超出 canvas 内存上限）"))),
      opts?.type ?? "image/png",
      opts?.quality,
    );
  });
  const out = { blob, width: canvas.width, height: canvas.height };
  canvas.width = 1; // 立即释放（iOS Safari 会缓存已弃用 canvas）
  canvas.height = 1;
  return out;
}

/** 流程套用渲染：solveFlow(flow, 买家槽位, 目标尺寸) → 重放 → PNG dataURL（预览与成品同一条路径） */
export async function renderFlowToDataURL(
  flow: WatermarkFlow,
  slotValues: SlotValues,
  targetSize: { width: number; height: number },
  opts?: { maxArea?: number },
): Promise<{ url: string; width: number; height: number }> {
  if (!isWeb()) throw new Error("流程渲染目前仅支持 H5");
  const size = capTargetSize(targetSize.width, targetSize.height, opts?.maxArea);
  const resolved = solveFlow(flow, slotValues, size);
  const canvas = await renderResolvedToCanvas(resolved);
  const out = { url: canvas.toDataURL("image/png"), width: canvas.width, height: canvas.height };
  canvas.width = 1;
  canvas.height = 1;
  return out;
}

/** 触发浏览器下载 */
export async function downloadDoc(
  doc: WatermarkDoc,
  slotValues: SlotValues,
  targetSize: { width: number; height: number },
  filename = "watermark.png",
): Promise<void> {
  const { blob } = await exportDocToBlob(doc, slotValues, targetSize);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
