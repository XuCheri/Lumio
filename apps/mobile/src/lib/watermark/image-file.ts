import { WATERMARK_ASSET_MAX_BYTES } from "@lumio/shared";
import { isWeChat } from "./notify";
import {
  parseImageDataUrl,
  readRenderData,
  MAX_RENDER_BYTES,
  type ImageUpload,
  type RenderSaveOptions,
  type RenderSaveResult,
} from "./image-data";

export async function saveRenderedDataUrl(
  dataUrl: string,
  options: RenderSaveOptions,
): Promise<RenderSaveResult> {
  options.assertCurrent();
  parseImageDataUrl(dataUrl, MAX_RENDER_BYTES);
  const response = await fetch(dataUrl);
  return saveRenderedImage(await response.blob(), options);
}

export async function createImageUpload(source: string): Promise<ImageUpload> {
  if (!/^(data:image\/(png|jpeg|webp);base64,|blob:)/.test(source))
    throw new Error("请重新选择本地图片，不能上传外部图片地址");
  if (source.startsWith("data:")) parseImageDataUrl(source);
  const response = await fetch(source);
  if (!response.ok) throw new Error("本地图片已失效，请重新选择");
  const blob = await response.blob();
  if (blob.size > WATERMARK_ASSET_MAX_BYTES)
    throw new Error("图片不能超过 8 MB");
  const formData = new FormData();
  formData.append("file", blob, "watermark-image");
  return { formData, dispose() {} };
}

export async function saveRenderedImage(
  blob: Blob,
  options: RenderSaveOptions,
): Promise<RenderSaveResult> {
  await readRenderData(blob, options);
  options.assertCurrent();
  const url = URL.createObjectURL(blob);
  const dispose = () => URL.revokeObjectURL(url);
  if (isWeChat())
    return { previewUrl: url, dispose, message: "长按成品图片保存" };
  try {
    const a = document.createElement("a");
    a.href = url;
    a.download = `lumio-${options.title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(0, 80)}.png`;
    a.click();
    // Revoking synchronously can cancel a browser download. The screen also cleans up on exit.
    setTimeout(dispose, 60_000);
    return { dispose, message: "已发起下载，请查看浏览器下载记录" };
  } catch (error) {
    dispose();
    throw error;
  }
}
