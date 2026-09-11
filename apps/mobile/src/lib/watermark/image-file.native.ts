import { File, Paths } from "expo-file-system";
import * as MediaLibrary from "expo-media-library/legacy";
import { Asset as MediaAsset } from "expo-media-library";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";
import { WATERMARK_ASSET_MAX_BYTES } from "@lumio/shared";
import {
  parseImageDataUrl,
  readRenderData,
  PhotoPermissionError,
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
  const data = parseImageDataUrl(dataUrl, MAX_RENDER_BYTES);
  const file = temporaryFile("png");
  try {
    file.create();
    file.write(data.base64, { encoding: "base64" });
    return await saveRenderedImage(file, options);
  } finally {
    remove(file);
  }
}

let sequence = 0;
function temporaryFile(extension: string) {
  return new File(
    Paths.cache,
    `lumio-image-${Date.now()}-${++sequence}-${Math.random().toString(36).slice(2)}.${extension}`,
  );
}
function remove(file: File) {
  if (file.exists) file.delete();
}

export async function createImageUpload(source: string): Promise<ImageUpload> {
  let data = source;
  if (/^(file:|content:)/.test(source)) {
    const file = new File(source);
    if (!file.exists || file.size <= 0 || file.size > WATERMARK_ASSET_MAX_BYTES)
      throw new Error("本地图片已失效或超过 8 MB，请重新选择");
    const mime =
      file.type ||
      (/\.jpe?g$/i.test(source)
        ? "image/jpeg"
        : /\.webp$/i.test(source)
          ? "image/webp"
          : "image/png");
    data = `data:${mime};base64,${await file.base64()}`;
  }
  const image = parseImageDataUrl(data);
  // Own a temporary copy for the complete multipart request, including token-refresh retries.
  const file = temporaryFile(image.extension);
  try {
    file.create();
    file.write(image.base64, { encoding: "base64" });
    const formData = new FormData();
    // Expo fetch reads File.bytes(); a React Native URI descriptor is not serializable here.
    formData.append("file", file);
    return { formData, dispose: () => remove(file) };
  } catch (error) {
    remove(file);
    throw error;
  }
}

export async function saveRenderedImage(
  blob: Blob,
  options: RenderSaveOptions,
): Promise<RenderSaveResult> {
  const image = await readRenderData(blob, options);
  options.assertCurrent();
  if (options.kind === "share") {
    if (!(await Sharing.isAvailableAsync()))
      throw new Error("此设备暂不支持系统分享，请使用保存到相册");
  } else if (Platform.OS === "ios" || Number(Platform.Version) < 29) {
    // SDK 56's legacy save API supports add-only permission; no album enumeration is needed.
    let permission = await MediaLibrary.getPermissionsAsync(true, ["photo"]);
    options.assertCurrent();
    if (!permission.granted && permission.canAskAgain)
      permission = await MediaLibrary.requestPermissionsAsync(true, ["photo"]);
    options.assertCurrent();
    if (!permission.granted) throw new PhotoPermissionError();
  }
  options.assertCurrent();
  const file = temporaryFile("png");
  try {
    file.create();
    file.write(image.base64, { encoding: "base64" });
    options.assertCurrent();
    if (options.kind === "share") {
      await Sharing.shareAsync(file.uri, {
        mimeType: "image/png",
        UTI: "public.png",
        dialogTitle: "保存水印成品",
      });
      // The OS does not report whether the user saved, shared, or cancelled.
      return { message: "已关闭系统分享窗口；是否保存请以所选应用为准" };
    }
    if (Platform.OS === "android") {
      await MediaAsset.create(file.uri);
    } else await MediaLibrary.saveToLibraryAsync(file.uri);
    return { message: "已保存到系统相册" };
  } finally {
    remove(file);
  }
}
