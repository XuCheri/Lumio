import { randomBytes } from "node:crypto";
import sharp from "sharp";

export function artworkImageFixture(size = 1024) {
  return sharp(randomBytes(size * size * 3), {
    raw: { width: size, height: size, channels: 3 },
  })
    .png()
    .toBuffer();
}
