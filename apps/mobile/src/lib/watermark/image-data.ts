import { WATERMARK_ASSET_MAX_BYTES } from "@lumio/shared";

export type ImageMime = "image/png" | "image/jpeg" | "image/webp";
export type PickedImage = { uri: string; width: number; height: number };
export const MAX_RENDER_BYTES = 20 * 1024 * 1024;

export function fitImage(width: number, height: number, maxLong = 2560) {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width < 1 ||
    height < 1 ||
    width * height > 100_000_000 ||
    !Number.isFinite(maxLong) ||
    maxLong < 1 ||
    maxLong > 4096
  )
    throw new Error("图片尺寸无效或过大，请选择较小的图片");
  const scale = Math.min(1, maxLong / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function header(base64: string) {
  // Only decode the header; works in Hermes without Buffer/atob or a full image copy.
  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const bytes: number[] = [];
  let bits = 0,
    buffer = 0;
  for (const char of base64.slice(0, 48)) {
    const value = alphabet.indexOf(char);
    if (value < 0) break;
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 255);
    }
  }
  return bytes;
}

export function parseImageDataUrl(
  source: string,
  maxBytes = WATERMARK_ASSET_MAX_BYTES,
) {
  const comma = source.indexOf(",");
  const mime = source
    .slice(0, comma)
    .match(/^data:(image\/(?:png|jpeg|webp));base64$/)?.[1] as
    | ImageMime
    | undefined;
  if (!mime) throw new Error("请重新选择 PNG、JPEG 或 WebP 图片");
  const base64 = source.slice(comma + 1);
  // Avoid an unbounded regex/decode on user-selected content.
  if (base64.length > Math.ceil(maxBytes / 3) * 4)
    throw new Error(`图片不能超过 ${maxBytes / 1024 / 1024} MB`);
  if (
    !base64 ||
    base64.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)
  )
    throw new Error("图片数据无效，请重新选择");
  const bytes =
    (base64.length / 4) * 3 -
    (base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0);
  if (bytes > maxBytes)
    throw new Error(`图片不能超过 ${maxBytes / 1024 / 1024} MB`);
  const prefix = header(base64);
  const actual: ImageMime | undefined =
    prefix.slice(0, 8).join(",") === "137,80,78,71,13,10,26,10"
      ? "image/png"
      : prefix[0] === 255 && prefix[1] === 216 && prefix[2] === 255
        ? "image/jpeg"
        : String.fromCharCode(...prefix.slice(0, 4)) === "RIFF" &&
            String.fromCharCode(...prefix.slice(8, 12)) === "WEBP"
          ? "image/webp"
          : undefined;
  if (actual !== mime) throw new Error("图片格式与内容不一致，请重新选择");
  return {
    mime,
    base64,
    bytes,
    header: prefix,
    extension: mime === "image/jpeg" ? "jpg" : mime.slice(6),
  };
}

export function readBlobDataUrl(blob: Blob): Promise<string> {
  // Native private responses are owned Expo Files; RN FileReader accepts only RN Blobs.
  const file = blob as Blob & { base64?: () => Promise<string> };
  if (typeof file.base64 === "function")
    return file.base64().then((data) => `data:${file.type};base64,${data}`);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === "string"
        ? resolve(reader.result)
        : reject(new Error("图片读取失败，请重试"));
    reader.onerror = () => reject(new Error("图片读取失败，请重试"));
    reader.onabort = () => reject(new Error("图片读取已取消"));
    reader.readAsDataURL(blob);
  });
}

export async function readRenderData(
  blob: Blob,
  expected: { width: number; height: number },
) {
  if (
    blob.type.toLowerCase() !== "image/png" ||
    blob.size < 33 ||
    blob.size > MAX_RENDER_BYTES
  )
    throw new Error("成品文件无效，请刷新出图记录后重试");
  const image = parseImageDataUrl(
    await readBlobDataUrl(blob),
    MAX_RENDER_BYTES,
  );
  const uint32 = (offset: number) =>
    image.header.slice(offset, offset + 4).reduce((v, b) => v * 256 + b, 0);
  if (
    image.bytes !== blob.size ||
    image.mime !== "image/png" ||
    uint32(8) !== 13 ||
    String.fromCharCode(...image.header.slice(12, 16)) !== "IHDR" ||
    uint32(16) !== expected.width ||
    uint32(20) !== expected.height
  )
    throw new Error("成品尺寸或内容不一致，请重新下载");
  return image;
}

export type ImageUpload = { formData: FormData; dispose: () => void };
export type RenderSaveResult = {
  message: string;
  previewUrl?: string;
  dispose?: () => void;
};
export type RenderSaveOptions = {
  title: string;
  width: number;
  height: number;
  kind: "save" | "share";
  assertCurrent: () => void;
};
export class PhotoPermissionError extends Error {
  constructor() {
    super(
      "未获得保存照片的权限。可以打开系统设置允许保存，或使用「保存到文件／分享」。",
    );
    this.name = "PhotoPermissionError";
  }
}

export function releaseBlob(blob: Blob) {
  // React Native owns a native blob allocation; browsers do not expose close().
  (blob as Blob & { close?: () => void }).close?.();
}
