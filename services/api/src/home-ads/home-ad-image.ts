import { createHash } from "node:crypto";
import { BadRequestException } from "@nestjs/common";
import sharp from "sharp";

import {
  HOME_AD_IMAGE_MAX_BYTES,
  HOME_AD_IMAGE_MAX_PIXELS,
  HOME_AD_IMAGE_MAX_EDGE,
} from "@lumio/shared";
const digest = (data: Buffer) =>
  createHash("sha256").update(data).digest("hex");
const PNG_HEADER = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
function animatedPng(buffer: Buffer) {
  if (!buffer.subarray(0, 8).equals(PNG_HEADER)) return false;
  for (let offset = 8; offset + 12 <= buffer.length; ) {
    const length = buffer.readUInt32BE(offset);
    if (offset + 12 + length > buffer.length) break;
    if (buffer.toString("ascii", offset + 4, offset + 8) === "acTL")
      return true;
    offset += 12 + length;
  }
  return false;
}

/** Decode the supplied bytes; neither file name nor browser MIME is authoritative. */
export async function prepareHomeAdImage(buffer: Buffer, adId: string) {
  if (!buffer.length || buffer.length > HOME_AD_IMAGE_MAX_BYTES)
    throw new BadRequestException(
      "广告图片需为 8 MB 以内的静态 JPEG、PNG 或 WebP",
    );
  const png = buffer.subarray(0, 8).equals(PNG_HEADER);
  const jpeg = buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255;
  const webp =
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP";
  if (!(png || jpeg || webp) || animatedPng(buffer))
    throw new BadRequestException("请选择静态 JPEG、PNG 或 WebP 图片");
  try {
    const image = sharp(buffer, {
      failOn: "warning",
      limitInputPixels: HOME_AD_IMAGE_MAX_PIXELS,
    });
    const meta = await image.metadata();
    if (
      !meta.width ||
      !meta.height ||
      meta.width * meta.height > HOME_AD_IMAGE_MAX_PIXELS ||
      (meta.pages ?? 1) !== 1 ||
      !["jpeg", "png", "webp"].includes(meta.format)
    )
      throw new Error("unsupported image");
    const { data, info } = await image
      .rotate()
      .resize({
        width: HOME_AD_IMAGE_MAX_EDGE,
        height: HOME_AD_IMAGE_MAX_EDGE,
        fit: "inside",
        withoutEnlargement: true,
      })
      .toColourspace("srgb")
      .webp({ quality: 85 })
      .toBuffer({ resolveWithObject: true });
    if (!data.length || data.length > HOME_AD_IMAGE_MAX_BYTES)
      throw new Error("oversized output");
    return {
      data,
      requestHash: digest(
        Buffer.from(JSON.stringify({ adId, inputSha256: digest(buffer) })),
      ),
      sha256: digest(data),
      bytes: data.length,
      width: info.width,
      height: info.height,
    };
  } catch {
    throw new BadRequestException("图片无法完整解码，或超过 2400 万像素限制");
  }
}
