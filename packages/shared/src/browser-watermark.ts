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
} from "./index";

import { fontFamily } from "./watermark-fonts";
import { createPaintCanvas } from "./browser-paint";
import { paintUsesBase } from "./watermark-paint";

/**
 * H5 Canvas2D 重放器：消费 solve() 产出的 ResolvedDoc → 像素。
 *
 * 在浏览器、原生的本地 DOM 组件及 Worker 浏览器中运行（使用 document / Image）。
 * 模块顶层无 DOM 副作用，原生 bundle 可 import，但只能在 DOM 运行时执行出图函数。
 *
 * 后台审核预览与 H5 套用导出共用 solve 与重放逻辑；原生编辑器的即时预览仍需独立核对。
 */

/** 浏览器出图的工程面积上限，降低移动设备 Canvas 内存压力。 */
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
    else if (c.kind === "paint") {
      if (c.seedAssetRef) refs.add(c.seedAssetRef);
      if (c.baseAssetRef && paintUsesBase(c.operations))
        refs.add(c.baseAssetRef);
    } else if (c.kind === "tile") visit(c.unit);
  };
  for (const l of doc.layers) {
    visit(l.content);
    for (const effect of l.effects)
      if (effect.type === "patternFill") refs.add(effect.assetRef);
  }
  return [...refs];
}

async function preloadImages(
  refs: string[],
): Promise<Map<string, HTMLImageElement>> {
  const map = new Map<string, HTMLImageElement>();
  await Promise.all(
    refs.map(async (ref) => {
      try {
        map.set(ref, await loadImage(ref));
      } catch {
        throw new Error("素材图片加载失败，请重新读取流程后重试");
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

function textBox(
  ctx: CanvasRenderingContext2D,
  size: Extract<ResolvedSize, { mode: "text" }>,
): Box {
  let w = 0;
  for (const line of size.lines) w = Math.max(w, ctx.measureText(line).width);
  const lineHeight = size.fontSizePx * 1.25;
  return { w, h: lineHeight * Math.max(1, size.lines.length) };
}

/** 结算内容在自身坐标系里的包围盒（用于按 selfAnchor 定位）。
 *  图片一律尊重 solve 的 box（与预览一致），比例差异由 drawContent 的 cover 裁剪处理——
 *  审查 bug：之前按 naturalWidth 重算高度，与预览端策略相反导致预览≠导出。 */
function contentBox(
  ctx: CanvasRenderingContext2D,
  content: ResolvedContent,
  size: ResolvedSize,
  images: Map<string, HTMLImageElement>,
): Box {
  if (size.mode === "box") return { w: size.w, h: size.h };
  applyTextFont(ctx, content, size);
  return textBox(ctx, size);
}

function applyTextFont(
  ctx: CanvasRenderingContext2D,
  content: ResolvedContent,
  size: ResolvedSize,
): void {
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
function primeEffects(
  ctx: CanvasRenderingContext2D,
  effects: ResolvedEffect[],
): { strokeColor?: string; strokeWidthPx?: number } {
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
  const fill = effectFill(ctx, effects, box, images);
  switch (content.kind) {
    case "paint": {
      const pixels = capTargetSize(box.w, box.h);
      const paint = createPaintCanvas({
        ...pixels,
        seed: content.seedAssetRef
          ? images.get(content.seedAssetRef)
          : undefined,
        base: content.baseAssetRef
          ? images.get(content.baseAssetRef)
          : undefined,
      });
      try {
        paint.render(content.operations);
        if (fill) {
          const pctx = paint.canvas.getContext("2d")!;
          pctx.save();
          pctx.scale(pixels.width / box.w, pixels.height / box.h);
          pctx.globalCompositeOperation = "source-in";
          pctx.fillStyle = effectFill(pctx, effects, box, images)!;
          pctx.fillRect(0, 0, box.w, box.h);
          pctx.restore();
        }
        ctx.drawImage(paint.canvas, 0, 0, box.w, box.h);
      } finally {
        paint.dispose();
      }
      return;
    }
    case "image": {
      const img = images.get(content.assetRef);
      if (!img) return;
      // cover 裁剪（与预览端 expo-image contentFit="cover" 一致）：比例不合时裁边不拉伸
      const nw = img.naturalWidth || box.w;
      const nh = img.naturalHeight || box.h;
      const scale = Math.max(box.w / nw, box.h / nh);
      const sw = box.w / scale;
      const sh = box.h / scale;
      if (fill) {
        const size = capTargetSize(box.w, box.h),
          temp = offscreen(size.width, size.height);
        if (!temp) throw new Error("无法创建图像效果画布");
        temp.ctx.scale(size.width / box.w, size.height / box.h);
        temp.ctx.drawImage(
          img,
          (nw - sw) / 2,
          (nh - sh) / 2,
          sw,
          sh,
          0,
          0,
          box.w,
          box.h,
        );
        temp.ctx.globalCompositeOperation = "source-in";
        temp.ctx.fillStyle = effectFill(temp.ctx, effects, box, images)!;
        temp.ctx.fillRect(0, 0, box.w, box.h);
        ctx.drawImage(temp.canvas, 0, 0, box.w, box.h);
        temp.canvas.width = temp.canvas.height = 1;
      } else
        ctx.drawImage(
          img,
          (nw - sw) / 2,
          (nh - sh) / 2,
          sw,
          sh,
          0,
          0,
          box.w,
          box.h,
        );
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
        ctx.fillStyle = fill ?? content.color;
        ctx.fillText(line, 0, y);
      });
      return;
    }
    case "shape": {
      ctx.fillStyle = fill ?? content.fill ?? "transparent";
      ctx.strokeStyle = content.stroke ?? "transparent";
      ctx.lineWidth = 2; // 与预览端 borderWidth 2 对齐（之前默认 1px 导致预览≠导出）
      if (content.shape === "rect") {
        if (content.fill || fill) ctx.fillRect(0, 0, box.w, box.h);
        if (content.stroke) ctx.strokeRect(0, 0, box.w, box.h);
      } else if (content.shape === "circle") {
        ctx.beginPath();
        ctx.ellipse(
          box.w / 2,
          box.h / 2,
          box.w / 2,
          box.h / 2,
          0,
          0,
          Math.PI * 2,
        );
        if (content.fill || fill) ctx.fill();
        if (content.stroke) ctx.stroke();
      } else {
        // Arrows preserve their head, rather than silently becoming a line.
        ctx.beginPath();
        ctx.moveTo(0, box.h / 2);
        ctx.lineTo(box.w, box.h / 2);
        ctx.lineWidth = Math.max(1, box.h);
        if (content.stroke) ctx.stroke();
        if (content.shape === "arrow" && content.stroke) {
          const head = Math.min(box.w * 0.4, Math.max(box.h * 3, 12));
          ctx.beginPath();
          ctx.moveTo(box.w, box.h / 2);
          ctx.lineTo(box.w - head, box.h / 2 - head * 0.55);
          ctx.lineTo(box.w - head, box.h / 2 + head * 0.55);
          ctx.closePath();
          ctx.fillStyle = fill ?? content.stroke;
          ctx.fill();
        }
      }
      return;
    }
    case "tile":
      // tile 由 drawLayer 特殊处理
      return;
  }
}

function effectFill(
  ctx: CanvasRenderingContext2D,
  effects: ResolvedEffect[],
  box: Box,
  images: Map<string, HTMLImageElement>,
): CanvasGradient | CanvasPattern | undefined {
  let fill: CanvasGradient | CanvasPattern | undefined;
  for (const effect of effects) {
    if (effect.type === "gradientFill") {
      const dx = Math.cos(effect.angle),
        dy = Math.sin(effect.angle);
      const radius = (Math.abs(dx) * box.w + Math.abs(dy) * box.h) / 2;
      const gradient = ctx.createLinearGradient(
        box.w / 2 - dx * radius,
        box.h / 2 - dy * radius,
        box.w / 2 + dx * radius,
        box.h / 2 + dy * radius,
      );
      for (const stop of effect.stops)
        gradient.addColorStop(stop.offset, stop.color);
      fill = gradient;
    } else if (effect.type === "patternFill") {
      const img = images.get(effect.assetRef);
      if (!img) throw new Error("图案素材加载失败");
      const pattern = ctx.createPattern(img, "repeat");
      if (!pattern) throw new Error("无法创建图案填充");
      const scale = effect.scalePx / img.naturalWidth;
      pattern.setTransform(new DOMMatrix().scale(scale, scale));
      fill = pattern;
    }
  }
  return fill;
}

function drawTile(
  ctx: CanvasRenderingContext2D,
  layer: ResolvedLayer,
  W: number,
  H: number,
  images: Map<string, HTMLImageElement>,
): void {
  if (layer.content.kind !== "tile") return;
  const { unit, unitSize, angle, gapPx, stagger } = layer.content;
  const box = contentBox(ctx, unit, unitSize, images);
  const stepX = box.w + gapPx.x;
  const stepY = box.h + gapPx.y;
  if (stepX <= 0 || stepY <= 0) return;
  const diag = Math.hypot(W, H);
  const columns = Math.ceil((2 * diag) / stepX) + 2;
  const rows = Math.ceil((2 * diag) / stepY) + 2;
  if (!Number.isFinite(columns * rows) || columns * rows > 15000)
    throw new Error("水印平铺过密，请增加间距或放大水印后再试");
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
      drawContent(ctx, unit, unitSize, box, images, layer.effects);
      ctx.restore();
    }
  }
  ctx.restore();
}

function drawLayer(
  ctx: CanvasRenderingContext2D,
  layer: ResolvedLayer,
  W: number,
  H: number,
  images: Map<string, HTMLImageElement>,
): void {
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

function offscreen(
  w: number,
  h: number,
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  return ctx ? { canvas: c, ctx } : null;
}

/** 把已 solve 的 ResolvedDoc 画进一个新离屏 canvas（预加载所需图片，支持剪贴蒙版） */
export async function renderResolvedToCanvas(
  doc: ResolvedDoc,
): Promise<HTMLCanvasElement> {
  if (!isWeb()) throw new Error("Canvas 重放器仅支持 Web");
  if (
    !Number.isFinite(doc.width * doc.height) ||
    doc.width < 1 ||
    doc.height < 1 ||
    doc.width * doc.height > MAX_CANVAS_AREA
  )
    throw new Error("画布尺寸超过当前出图范围");
  const images = await preloadImages(collectAssetRefs(doc));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(doc.width);
  canvas.height = Math.round(doc.height);
  const W = canvas.width;
  const H = canvas.height;
  const ctx = canvas.getContext("2d");
  try {
    if (!ctx) throw new Error("无法获取 2D 上下文");
    const layers = doc.layers;
    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i]!;
      if (layer.clipToBelow && i > 0) {
        // Clipping must fail closed if a temporary surface cannot be allocated.
        const mask = offscreen(W, H);
        const lay = offscreen(W, H);
        try {
          if (!mask || !lay) throw new Error("无法创建剪贴画布");
          drawLayer(mask.ctx, layers[i - 1]!, W, H, images);
          drawLayer(lay.ctx, layer, W, H, images);
          lay.ctx.globalCompositeOperation = "destination-in";
          lay.ctx.drawImage(mask.canvas, 0, 0);
          ctx.drawImage(lay.canvas, 0, 0);
        } finally {
          if (mask) mask.canvas.width = mask.canvas.height = 1;
          if (lay) lay.canvas.width = lay.canvas.height = 1;
        }
        continue;
      }
      drawLayer(ctx, layer, W, H, images);
    }
    return canvas;
  } catch (error) {
    canvas.width = canvas.height = 1;
    throw error;
  }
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
  const resolved = solveDoc(doc, {}, size);
  resolved.layers = resolved.layers.filter((l) => idset.has(l.id));
  const below = resolved.layers.find((l) => l.id === belowId);
  const lay = resolved.layers.find((l) => l.id === layerId);
  if (!below || !lay) return "";
  const images = await preloadImages(collectAssetRefs(resolved));
  const layC = offscreen(size.width, size.height);
  const maskC = offscreen(size.width, size.height);
  try {
    if (!layC || !maskC) throw new Error("无法创建剪贴画布");
    drawLayer(maskC.ctx, below, size.width, size.height, images);
    drawLayer(layC.ctx, lay, size.width, size.height, images);
    layC.ctx.globalCompositeOperation = "destination-in";
    layC.ctx.drawImage(maskC.canvas, 0, 0);
    return layC.canvas.toDataURL("image/png");
  } finally {
    if (layC) layC.canvas.width = layC.canvas.height = 1;
    if (maskC) maskC.canvas.width = maskC.canvas.height = 1;
  }
}

/** 把 doc 里指定图层单独烘焙成一张 PNG dataURL（合并图层用；仅 Web） */
export async function bakeLayersToDataURL(
  doc: WatermarkDoc,
  layerIds: string[],
  target: { width: number; height: number },
): Promise<string> {
  if (!isWeb()) throw new Error("合并仅支持 Web");
  const size = capTargetSize(target.width, target.height);
  const idset = new Set(layerIds);
  const resolved = solveDoc(doc, {}, size);
  resolved.layers = resolved.layers.filter((l) => idset.has(l.id));
  if (
    resolved.layers.some(
      (l) => l.content.kind === "paint" && paintUsesBase(l.content.operations),
    )
  )
    throw new Error("含模糊画笔的图层需要在换图时重放，请保留独立图层");
  const canvas = await renderResolvedToCanvas(resolved);
  try {
    return canvas.toDataURL("image/png");
  } finally {
    canvas.width = canvas.height = 1;
  }
}

/** 面积上限保护：超过 MAX_CANVAS_AREA 时等比缩小目标尺寸 */
export function capTargetSize(
  width: number,
  height: number,
  maxArea = MAX_CANVAS_AREA,
): { width: number; height: number } {
  if (
    ![width, height, maxArea].every(Number.isFinite) ||
    width <= 0 ||
    height <= 0 ||
    maxArea <= 0
  )
    throw new Error("画布尺寸无效");
  maxArea = Math.min(maxArea, MAX_CANVAS_AREA);
  const area = width * height;
  if (area <= maxArea)
    return {
      width: Math.max(1, Math.round(width)),
      height: Math.max(1, Math.round(height)),
    };
  const scale = Math.sqrt(maxArea / area);
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
  };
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
  opts?: {
    type?: "image/png" | "image/jpeg";
    quality?: number;
    maxArea?: number;
  },
): Promise<ExportResult> {
  if (!isWeb()) throw new Error("Canvas 导出仅支持 Web");
  const size = capTargetSize(
    targetSize.width,
    targetSize.height,
    opts?.maxArea,
  );
  const resolved = solveDoc(doc, slotValues, size);
  const canvas = await renderResolvedToCanvas(resolved);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) =>
        b
          ? resolve(b)
          : reject(new Error("导出失败（可能超出 canvas 内存上限）")),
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
  flow: Pick<WatermarkFlow, "doc" | "slots">,
  slotValues: SlotValues,
  targetSize: { width: number; height: number },
  opts?: { maxArea?: number },
): Promise<{ url: string; width: number; height: number }> {
  if (!isWeb()) throw new Error("流程渲染目前仅支持 H5");
  const size = capTargetSize(
    targetSize.width,
    targetSize.height,
    opts?.maxArea,
  );
  const resolved = solveFlow(flow, slotValues, size);
  const canvas = await renderResolvedToCanvas(resolved);
  const out = {
    url: canvas.toDataURL("image/png"),
    width: canvas.width,
    height: canvas.height,
  };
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
