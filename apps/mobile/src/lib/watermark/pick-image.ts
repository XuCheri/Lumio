import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";

/**
 * 选图：Web 用 <input type=file> 读入并压缩成 data URL（可嵌 canvas + 持久化）；原生用 expo-image-picker。
 * 压缩（审查 high：整张手机照片 dataURL 必超 localStorage 5MB 配额且拖垮渲染）：
 * - 长边压到 maxLong（默认 2560，iOS canvas 面积限制内的高清档）
 * - JPEG 0.85 输出；PNG（透明 logo）保留 PNG 格式
 */
export interface PickedImage {
  uri: string;
  width: number;
  height: number;
}

function compress(img: HTMLImageElement, maxLong: number, keepPng: boolean): PickedImage {
  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  const scale = Math.min(1, maxLong / Math.max(nw, nh));
  const w = Math.max(1, Math.round(nw * scale));
  const h = Math.max(1, Math.round(nh * scale));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) return { uri: img.src, width: nw, height: nh };
  ctx.drawImage(img, 0, 0, w, h);
  const uri = keepPng ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", 0.85);
  return { uri, width: w, height: h };
}

function pickWeb(maxLong: number): Promise<PickedImage | null> {
  if (typeof document === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      const keepPng = file.type === "image/png"; // 透明 logo 保 PNG
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => resolve(compress(img, maxLong, keepPng));
        img.onerror = () => resolve(null);
        img.src = reader.result as string;
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    };
    input.click();
  });
}

async function pickNative(): Promise<PickedImage | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) return null;
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.85 });
  if (res.canceled || !res.assets.length) return null;
  const a = res.assets[0];
  return { uri: a.uri, width: a.width ?? 0, height: a.height ?? 0 };
}

export function pickImage(opts?: { maxLong?: number }): Promise<PickedImage | null> {
  const maxLong = opts?.maxLong ?? 2560;
  return Platform.OS === "web" ? pickWeb(maxLong) : pickNative();
}
