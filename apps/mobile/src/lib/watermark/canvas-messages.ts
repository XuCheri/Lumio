import { WatermarkPaintContent } from "@lumio/shared";
import { MAX_RENDER_BYTES, parseImageDataUrl } from "./image-data";

export type CanvasMessage =
  | { type: "lumio.paint.done"; data: WatermarkPaintContent }
  | { type: "lumio.paint.cancel" }
  | {
      type: "lumio.render.done";
      data: { id: string; dataUrl: string; width: number; height: number };
    }
  | { type: "lumio.render.error"; data: { id: string; message: string } };

/** Terminal events need no reply: the native handler may close this WebView. */
export function postCanvasMessage(message: CanvasMessage): boolean {
  if (typeof window === "undefined") return false;
  const host = window as Window & {
    ReactNativeWebView?: { postMessage: (text: string) => void };
    $$EXPO_INITIAL_PROPS?: unknown;
  };
  const bridge = host.ReactNativeWebView;
  if (!bridge || typeof host.$$EXPO_INITIAL_PROPS === "undefined") return false;
  bridge.postMessage(JSON.stringify(message));
  return true;
}

export function readCanvasMessage(raw: string): CanvasMessage | null {
  if (raw.length > Math.ceil((MAX_RENDER_BYTES * 4) / 3) + 200_000)
    throw new Error("画布结果过大，请减小图片尺寸");
  const message = JSON.parse(raw);
  if (!message || typeof message !== "object") return null;
  if (message.type === "lumio.paint.cancel") return { type: message.type };
  if (message.type === "lumio.paint.done")
    return {
      type: message.type,
      data: WatermarkPaintContent.parse(message.data),
    };
  if (!["lumio.render.done", "lumio.render.error"].includes(message.type))
    return null;
  const data = message.data;
  if (!data || typeof data.id !== "string" || !data.id || data.id.length > 100)
    throw new Error("画布任务标识无效");
  if (message.type === "lumio.render.error") {
    if (typeof data.message !== "string" || data.message.length > 2000)
      throw new Error("画布错误信息无效");
    return { type: message.type, data: { id: data.id, message: data.message } };
  }
  if (
    ![data.width, data.height].every(
      (n) => Number.isInteger(n) && n > 0 && n <= 4096,
    )
  )
    throw new Error("画布结果尺寸无效");
  if (
    typeof data.dataUrl !== "string" ||
    parseImageDataUrl(data.dataUrl, MAX_RENDER_BYTES).mime !== "image/png"
  )
    throw new Error("画布结果必须为 PNG 图片");
  return {
    type: message.type,
    data: {
      id: data.id,
      dataUrl: data.dataUrl,
      width: data.width,
      height: data.height,
    },
  };
}
