import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import sharp from "sharp";
import { prepareArtworkImage } from "./artwork-image";

test("母版保留原字节、中文文件名及方向，预览独立解码且剥离 EXIF", async () => {
  const original = await sharp({
    create: { width: 1200, height: 800, channels: 3, background: "#2266bb" },
  })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .toBuffer();
  const result = await prepareArtworkImage({
    buffer: original,
    originalname: Buffer.from("测试母版.jpg").toString("latin1"),
  });
  assert.equal(result.metadata.fileName, "测试母版.jpg");
  assert.deepEqual(result.original, original);
  assert.equal(
    result.metadata.sha256,
    createHash("sha256").update(original).digest("hex"),
  );
  assert.deepEqual(
    [result.metadata.width, result.metadata.height],
    [800, 1200],
  );
  const preview = await sharp(result.preview).metadata();
  assert.equal(preview.format, "webp");
  assert.equal(preview.height, 640);
  assert.equal(preview.exif, undefined);
  assert.equal(preview.icc, undefined);
});
test("不依赖扩展名，拒绝脚本、损坏图片、动画和超大尺寸", async () => {
  const png = await sharp({
    create: { width: 64, height: 64, channels: 4, background: "#2266bb" },
  })
    .png()
    .toBuffer();
  const apngMarker = Buffer.concat([
    png.subarray(0, 33),
    Buffer.from([0, 0, 0, 8]),
    Buffer.from("acTL"),
    Buffer.alloc(12),
    png.subarray(33),
  ]);
  const tooWide = await sharp({
    create: { width: 12001, height: 1, channels: 3, background: "#2266bb" },
  })
    .png()
    .toBuffer();
  for (const buffer of [
    Buffer.alloc(0),
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'),
    png.subarray(0, 60),
    apngMarker,
    tooWide,
  ])
    await assert.rejects(
      prepareArtworkImage({ buffer, originalname: "looks-like.png" }),
    );
  assert.equal(
    (await prepareArtworkImage({ buffer: png, originalname: "renamed.txt" }))
      .metadata.mime,
    "image/png",
  );
});
