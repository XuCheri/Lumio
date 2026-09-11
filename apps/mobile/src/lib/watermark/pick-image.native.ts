import * as ImagePicker from "expo-image-picker";
import {
  ImageManipulator,
  SaveFormat,
  type ImageRef,
} from "expo-image-manipulator";
import { File } from "expo-file-system";
import { fitImage, parseImageDataUrl, type PickedImage } from "./image-data";
export type { PickedImage } from "./image-data";

let picking = false;
export async function pickImage(opts?: {
  maxLong?: number;
}): Promise<PickedImage | null> {
  if (picking) return null;
  picking = true;
  try {
    // System photo picker grants access to the selected item; do not request the whole library.
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: false,
      allowsEditing: false,
      quality: 1,
      exif: false,
    });
    if (result.canceled || !result.assets?.length) return null;
    return await normalizePickedImage(result.assets[0], opts?.maxLong ?? 2560);
  } finally {
    picking = false;
  }
}

export async function normalizePickedImage(
  asset: {
    uri: string;
    width: number;
    height: number;
    mimeType?: string | null;
    fileName?: string | null;
  },
  maxLong: number,
): Promise<PickedImage> {
  const size = fitImage(asset.width, asset.height, maxLong);
  const jpeg =
    /image\/(jpeg|heic|heif)/i.test(asset.mimeType ?? "") ||
    /\.(jpe?g|heic|heif)$/i.test(asset.fileName ?? "");
  const context = ImageManipulator.manipulate(asset.uri);
  let rendered: ImageRef | undefined;
  let output: string | undefined;
  try {
    context.resize(size);
    rendered = await context.renderAsync();
    const saved = await rendered.saveAsync({
      format: jpeg ? SaveFormat.JPEG : SaveFormat.PNG,
      compress: jpeg ? 0.85 : 1,
      base64: true,
    });
    output = saved.uri;
    if (!saved.base64) throw new Error("无法处理这张图片，请选择其他图片");
    const uri = `data:image/${jpeg ? "jpeg" : "png"};base64,${saved.base64}`;
    parseImageDataUrl(uri);
    // Embedded pixels do not depend on the picker's temporary file after a restart.
    return { uri, width: saved.width, height: saved.height };
  } finally {
    rendered?.release();
    context.release();
    if (output) {
      const file = new File(output);
      if (file.exists) file.delete();
    }
  }
}
