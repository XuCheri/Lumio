import { fitImage, parseImageDataUrl, type PickedImage } from "./image-data";
export type { PickedImage } from "./image-data";

/**
 * 选图：Web 用 <input type=file> 读入并压缩成 data URL（可嵌 canvas + 持久化）；原生用 expo-image-picker。
 * 压缩（审查 high：整张手机照片 dataURL 必超 localStorage 5MB 配额且拖垮渲染）：
 * - 长边压到 maxLong（默认 2560，iOS canvas 面积限制内的高清档）
 * - JPEG 0.85 输出；PNG（透明 logo）保留 PNG 格式
 */
function compress(
  img: HTMLImageElement,
  maxLong: number,
  keepPng: boolean,
): PickedImage {
  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  const { width: w, height: h } = fitImage(nw, nh, maxLong);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("无法处理图片，请重新打开页面后重试");
  ctx.drawImage(img, 0, 0, w, h);
  const uri = keepPng
    ? c.toDataURL("image/png")
    : c.toDataURL("image/jpeg", 0.85);
  parseImageDataUrl(uri);
  return { uri, width: w, height: h };
}

function pickWeb(maxLong: number): Promise<PickedImage | null> {
  if (typeof document === "undefined") return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.oncancel = () => resolve(null);
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      const keepPng = file.type === "image/png" || file.type === "image/webp";
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          try {
            resolve(compress(img, maxLong, keepPng));
          } catch (error) {
            reject(error);
          }
        };
        img.onerror = () =>
          reject(new Error("无法读取这张图片，请选择其他图片"));
        img.src = reader.result as string;
      };
      reader.onerror = () => reject(new Error("图片读取失败，请重试"));
      reader.readAsDataURL(file);
    };
    input.click();
  });
}

export function pickImage(opts?: {
  maxLong?: number;
}): Promise<PickedImage | null> {
  const maxLong = opts?.maxLong ?? 2560;
  return pickWeb(maxLong);
}
