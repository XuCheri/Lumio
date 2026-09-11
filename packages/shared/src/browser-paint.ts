import {
  PAINT_BLUR_RATIO,
  type PaintOperation,
  type PaintStroke,
} from "./watermark-paint";

type Surface = { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D };
function surface(width: number, height: number): Surface {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width * height > 16_777_216
  )
    throw new Error("绘制画布尺寸无效或过大");
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建绘制画布");
  return { canvas, ctx };
}

export function drawCover(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  w: number,
  h: number,
): void {
  const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight);
  const sw = w / scale,
    sh = h / scale;
  ctx.drawImage(
    image,
    (image.naturalWidth - sw) / 2,
    (image.naturalHeight - sh) / 2,
    sw,
    sh,
    0,
    0,
    w,
    h,
  );
}

/** Three separable box passes approximate Gaussian blur without Canvas.filter (absent in some WKWebViews).
 * Work on premultiplied pixels, clamp edges and use two byte buffers regardless of brush count. */
function blurPixels(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  radius: number,
): void {
  const image = ctx.getImageData(0, 0, width, height),
    data = image.data;
  const temp = new Uint8ClampedArray(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3]! / 255;
    data[i] = data[i]! * alpha;
    data[i + 1] = data[i + 1]! * alpha;
    data[i + 2] = data[i + 2]! * alpha;
  }
  const count = radius * 2 + 1;
  const pass = (
    src: Uint8ClampedArray,
    dst: Uint8ClampedArray,
    vertical: boolean,
  ) => {
    const major = vertical ? width : height,
      minor = vertical ? height : width;
    const stride = vertical ? width * 4 : 4;
    for (let line = 0; line < major; line++) {
      const start = vertical ? line * 4 : line * width * 4;
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (let k = -radius; k <= radius; k++) {
        const p = start + Math.min(minor - 1, Math.max(0, k)) * stride;
        r += src[p]!;
        g += src[p + 1]!;
        b += src[p + 2]!;
        a += src[p + 3]!;
      }
      for (let pos = 0; pos < minor; pos++) {
        const p = start + pos * stride;
        dst[p] = r / count;
        dst[p + 1] = g / count;
        dst[p + 2] = b / count;
        dst[p + 3] = a / count;
        const leave = start + Math.max(0, pos - radius) * stride;
        const enter = start + Math.min(minor - 1, pos + radius + 1) * stride;
        r += src[enter]! - src[leave]!;
        g += src[enter + 1]! - src[leave + 1]!;
        b += src[enter + 2]! - src[leave + 2]!;
        a += src[enter + 3]! - src[leave + 3]!;
      }
    }
  };
  for (let n = 0; n < 3; n++) {
    pass(data, temp, false);
    pass(temp, data, true);
  }
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3]!;
    if (!alpha) continue;
    data[i] = (data[i]! * 255) / alpha;
    data[i + 1] = (data[i + 1]! * 255) / alpha;
    data[i + 2] = (data[i + 2]! * 255) / alpha;
  }
  ctx.putImageData(image, 0, 0);
}

function strokePath(
  ctx: CanvasRenderingContext2D,
  stroke: PaintStroke,
  w: number,
  h: number,
): void {
  ctx.lineWidth = Math.max(1, stroke.sizeRatio * Math.min(w, h));
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = ctx.fillStyle = stroke.color;
  ctx.beginPath();
  if (stroke.points.length === 1) {
    const p = stroke.points[0]!;
    ctx.arc(p[0] * w, p[1] * h, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    stroke.points.forEach((p, i) =>
      i ? ctx.lineTo(p[0] * w, p[1] * h) : ctx.moveTo(p[0] * w, p[1] * h),
    );
    ctx.stroke();
  }
}

/** A local, disposable replay context. It never serializes the base image into a recipe. */
export function createPaintCanvas(options: {
  width: number;
  height: number;
  seed?: HTMLImageElement;
  base?: HTMLImageElement;
}) {
  const { width: w, height: h, seed, base } = options;
  const main = surface(w, h);
  let scratch: Surface | undefined, blurred: Surface | undefined;
  const scratchSurface = () => (scratch ??= surface(w, h));
  const getBlur = () => {
    if (!base) throw new Error("模糊画笔需要当前目标图，请重新选择图片");
    if (!blurred) {
      blurred = surface(w, h);
      drawCover(blurred.ctx, base, w, h);
      blurPixels(
        blurred.ctx,
        w,
        h,
        Math.max(1, Math.round(Math.min(w, h) * PAINT_BLUR_RATIO)),
      );
    }
    return blurred.canvas;
  };
  const apply = (op: PaintOperation, ctx = main.ctx) => {
    if (op.kind === "clear") {
      ctx.clearRect(0, 0, w, h);
      return;
    }
    if (op.kind === "fill") {
      ctx.save();
      ctx.globalCompositeOperation = "source-in";
      ctx.fillStyle = op.color;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
      return;
    }
    if (op.kind === "outline") {
      const copy = scratchSurface();
      copy.ctx.clearRect(0, 0, w, h);
      copy.ctx.drawImage(ctx.canvas, 0, 0);
      ctx.save();
      ctx.clearRect(0, 0, w, h);
      const radius = (op.sizeRatio * Math.min(w, h)) / 2;
      for (let n = 0; n < 24; n++) {
        const angle = (n / 24) * Math.PI * 2;
        ctx.drawImage(
          copy.canvas,
          Math.cos(angle) * radius,
          Math.sin(angle) * radius,
        );
      }
      ctx.globalCompositeOperation = "source-in";
      ctx.fillStyle = op.color;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "source-over";
      ctx.drawImage(copy.canvas, 0, 0);
      ctx.restore();
      return;
    }
    // Prepare a blur mask before touching the target, so missing input cannot partially alter a stroke.
    let mask: HTMLCanvasElement | undefined;
    if (op.tool === "blur") {
      const source = getBlur(),
        temp = scratchSurface();
      temp.ctx.clearRect(0, 0, w, h);
      strokePath(temp.ctx, { ...op, color: "#000000" }, w, h);
      temp.ctx.save();
      temp.ctx.globalCompositeOperation = "source-in";
      temp.ctx.drawImage(source, 0, 0);
      temp.ctx.restore();
      mask = temp.canvas;
    }
    ctx.save();
    ctx.globalCompositeOperation =
      op.tool === "eraser"
        ? "destination-out"
        : op.alphaLock
          ? "source-atop"
          : "source-over";
    if (mask) ctx.drawImage(mask, 0, 0);
    else strokePath(ctx, op, w, h);
    ctx.restore();
  };
  const render = (operations: PaintOperation[]) => {
    main.ctx.clearRect(0, 0, w, h);
    const clear = operations.map((op) => op.kind).lastIndexOf("clear");
    if (seed && clear < 0) drawCover(main.ctx, seed, w, h);
    for (const op of operations.slice(clear + 1)) apply(op);
    return main.canvas;
  };
  return {
    canvas: main.canvas,
    apply,
    render,
    dispose() {
      for (const s of [main, scratch, blurred])
        if (s) s.canvas.width = s.canvas.height = 1;
    },
  };
}
