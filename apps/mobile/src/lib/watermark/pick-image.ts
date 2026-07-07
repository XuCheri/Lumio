import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";

/**
 * 选图：Web 用 <input type=file> 读成 data URL（可嵌入 canvas + 持久化，刷新不失效）；
 * 原生用 expo-image-picker。返回统一的 {uri,width,height}。
 */
export interface PickedImage {
  uri: string;
  width: number;
  height: number;
}

function pickWeb(): Promise<PickedImage | null> {
  if (typeof document === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      const reader = new FileReader();
      reader.onload = () => {
        const uri = reader.result as string; // data URL
        const img = new Image();
        img.onload = () => resolve({ uri, width: img.naturalWidth, height: img.naturalHeight });
        img.onerror = () => resolve(null);
        img.src = uri;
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
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
  if (res.canceled || !res.assets.length) return null;
  const a = res.assets[0];
  return { uri: a.uri, width: a.width ?? 0, height: a.height ?? 0 };
}

export function pickImage(): Promise<PickedImage | null> {
  return Platform.OS === "web" ? pickWeb() : pickNative();
}
