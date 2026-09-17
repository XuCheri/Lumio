import { createHash } from "node:crypto";
import { BadRequestException } from "@nestjs/common";
import sharp from "sharp";
import {
  PROFILE_AVATAR_MAX_BYTES,
  PROFILE_AVATAR_MAX_PIXELS,
  PROFILE_AVATAR_SIZE,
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
export async function prepareProfileAvatar(buffer: Buffer, userId: string) {
  if (!buffer.length || buffer.length > PROFILE_AVATAR_MAX_BYTES)
    throw new BadRequestException("头像需为 8 MB 以内的静态 JPEG、PNG 或 WebP");
  const png = buffer.subarray(0, 8).equals(PNG_HEADER);
  const jpeg = buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255;
  const webp =
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP";
  if (!(png || jpeg || webp) || animatedPng(buffer))
    throw new BadRequestException("请选择静态 JPEG、PNG 或 WebP 头像");
  try {
    const image = sharp(buffer, {
      failOn: "warning",
      limitInputPixels: PROFILE_AVATAR_MAX_PIXELS,
    });
    const metadata = await image.metadata();
    if (
      !metadata.width ||
      !metadata.height ||
      metadata.width * metadata.height > PROFILE_AVATAR_MAX_PIXELS ||
      (metadata.pages ?? 1) !== 1 ||
      !["jpeg", "png", "webp"].includes(metadata.format)
    )
      throw new Error("unsupported image");
    const { data, info } = await image
      .rotate()
      .resize({
        width: PROFILE_AVATAR_SIZE,
        height: PROFILE_AVATAR_SIZE,
        fit: "cover",
        position: "centre",
      })
      .toColourspace("srgb")
      .webp({ quality: 85 })
      .toBuffer({ resolveWithObject: true });
    if (
      !data.length ||
      data.length > PROFILE_AVATAR_MAX_BYTES ||
      info.width !== PROFILE_AVATAR_SIZE ||
      info.height !== PROFILE_AVATAR_SIZE
    )
      throw new Error("invalid output");
    return {
      data,
      requestHash: digest(
        Buffer.from(JSON.stringify({ userId, inputSha256: digest(buffer) })),
      ),
      sha256: digest(data),
      bytes: data.length,
      width: info.width,
      height: info.height,
    };
  } catch {
    throw new BadRequestException("头像无法完整解码，或超过 2400 万像素限制");
  }
}
