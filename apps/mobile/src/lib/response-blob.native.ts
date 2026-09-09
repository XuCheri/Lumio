import { File, Paths } from "expo-file-system";
import { MAX_RENDER_BYTES } from "./watermark/image-data";

// Expo fetch's Response.blob() uses an ArrayBuffer constructor unsupported by RN Blob.
// Private image responses use an owned File that can be read and explicitly released.
export async function readResponseBlob(response: Response): Promise<Blob> {
  const mime = response.headers
    .get("content-type")
    ?.split(";")[0]
    ?.trim()
    .toLowerCase();
  const extension = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
  }[mime ?? ""];
  const declaredSize = Number(response.headers.get("content-length"));
  if (!extension || declaredSize > MAX_RENDER_BYTES)
    throw new Error("图片响应格式或大小无效，请重试");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!bytes.length || bytes.length > MAX_RENDER_BYTES)
    throw new Error("图片响应大小无效，请重试");
  const file = new File(
    Paths.cache,
    `lumio-response-${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`,
  );
  const close = () => {
    if (file.exists) file.delete();
  };
  try {
    file.create();
    file.write(bytes);
    return Object.assign(file, { close });
  } catch (error) {
    close();
    throw error;
  }
}
