import { createHash } from "node:crypto";
import { BadRequestException } from "@nestjs/common";
import sharp from "sharp";
import {
  ARTWORK_MAX_BYTES,
  ARTWORK_MAX_PIXELS,
  ARTWORK_MAX_SIDE,
  ARTWORK_PREVIEW_SIDE,
  ArtworkUploadMetadata,
} from "@lumio/shared";

const digest = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");
function hasAnimation(buffer: Buffer): boolean {
  if (
    !buffer
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return false;
  for (let offset = 8; offset + 12 <= buffer.length; ) {
    const length = buffer.readUInt32BE(offset);
    if (offset + 12 + length > buffer.length) break;
    if (buffer.toString("ascii", offset + 4, offset + 8) === "acTL")
      return true;
    offset += length + 12;
  }
  return false;
}
export async function prepareArtworkImage(
  file: Pick<Express.Multer.File, "buffer" | "originalname">,
  limits?: { maxBytes: number; maxPixels: number; maxSide: number },
) {
  const buffer = file.buffer;
  if (!buffer.length || buffer.length > (limits?.maxBytes ?? ARTWORK_MAX_BYTES))
    throw new BadRequestException("图片大小需为 1 字节至 20 MB");
  const png = buffer
    .subarray(0, 8)
    .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const jpeg = buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255;
  const webp =
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP";
  if (!(png || jpeg || webp) || hasAnimation(buffer))
    throw new BadRequestException("请选择静态 PNG、JPEG 或 WebP 图片");
  try {
    const input = sharp(buffer, {
      failOn: "warning",
      limitInputPixels: limits?.maxPixels ?? ARTWORK_MAX_PIXELS,
    });
    const metadata = await input.metadata();
    if (
      !metadata.width ||
      !metadata.height ||
      metadata.width > (limits?.maxSide ?? ARTWORK_MAX_SIDE) ||
      metadata.height > (limits?.maxSide ?? ARTWORK_MAX_SIDE) ||
      metadata.width * metadata.height > (limits?.maxPixels ?? ARTWORK_MAX_PIXELS) ||
      (metadata.pages ?? 1) !== 1 ||
      !["png", "jpeg", "webp"].includes(metadata.format)
    )
      throw new Error("unsupported image");
    const { data: preview, info } = await input
      .rotate()
      .resize({
        width: ARTWORK_PREVIEW_SIDE,
        height: ARTWORK_PREVIEW_SIDE,
        fit: "inside",
        withoutEnlargement: true,
      })
      .toColourspace("srgb")
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
    let originalName = file.originalname;
    if ([...originalName].every((char) => char.charCodeAt(0) <= 255)) {
      try {
        originalName = new TextDecoder("utf-8", { fatal: true }).decode(
          Buffer.from(originalName, "latin1"),
        );
      } catch {}
    }
    const fileName =
      originalName
        .replace(/\\/g, "/")
        .split("/")
        .pop()!
        .replace(/[\u0000-\u001f\u007f]/g, "")
        .trim()
        .slice(0, 200) || "未命名图片";
    const view = ArtworkUploadMetadata.parse({
      fileName,
      bytes: buffer.length,
      sha256: digest(buffer),
      mime: `image/${metadata.format}`,
      width: metadata.autoOrient.width,
      height: metadata.autoOrient.height,
      previewSha256: digest(preview),
      previewBytes: preview.length,
      previewWidth: info.width,
      previewHeight: info.height,
    });
    return { metadata: view, original: buffer, preview };
  } catch {
    throw new BadRequestException(
      limits ? `图片无法完整解码，或超过 ${limits.maxSide} 像素单边限制` : "图片无法完整解码，或超过 12000 像素单边／4000 万像素限制",
    );
  }
}
