import assert from "node:assert/strict";
import test from "node:test";
import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import {
  compileFlow,
  type PaintOperation,
  type WatermarkRenderClaim,
} from "@lumio/shared";
import { RenderFailure, renderImage } from "./render";

async function sample() {
  const id = randomUUID(),
    ref = `wm-asset:${id}`;
  const bytes = await sharp({
    create: { width: 96, height: 64, channels: 4, background: "#224466" },
  })
    .webp({ lossless: true })
    .toBuffer();
  const flow = compileFlow(
    { schemaVersion: 1, canvas: {}, layers: [] },
    {
      id: "test",
      title: "synthetic render",
      sellerId: "test",
      sellerName: "test",
      coverUrl: "",
    },
  );
  const base = flow.doc.layers[0]!;
  flow.doc.layers.push({
    ...base,
    id: "red",
    locked: false,
    content: { kind: "shape", shape: "rect", fill: "#ff0000" },
    transform: {
      ...base.transform,
      parentAnchor: { x: 0.5, y: 0.5 },
      selfAnchor: { x: 0.5, y: 0.5 },
      sizeMode: "shorter_edge",
      sizeRatio: 0.5,
    },
  });
  const job: WatermarkRenderClaim = {
    id: randomUUID(),
    leaseToken: randomUUID(),
    leaseUntil: new Date(Date.now() + 120000).toISOString(),
    width: 96,
    height: 64,
    recipe: {
      editorVersion: "1",
      doc: flow.doc,
      slots: flow.slots,
      standardTestSizes: [],
      canvasSize: null,
    },
    slotValues: { base: ref },
    materials: [
      {
        id,
        bytes: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"),
      },
    ],
  };
  return { job, buffers: new Map([[id, bytes]]) };
}
test("isolated browser generates an actual PNG with the intended layer and target pixels", async () => {
  const { job, buffers } = await sample();
  const png = await renderImage(job, buffers);
  const { data, info } = await sharp(png)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  assert.equal(info.width, 96);
  assert.equal(info.height, 64);
  const pixel = (x: number, y: number) => [
    ...data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3),
  ];
  assert.deepEqual(pixel(0, 0), [34, 68, 102]);
  assert.deepEqual(pixel(48, 32), [255, 0, 0]);
});
test("rejects changed bytes and external image references before rendering", async () => {
  const { job, buffers } = await sample();
  await assert.rejects(
    renderImage(job, new Map([[job.materials[0]!.id, Buffer.from("changed")]])),
    (e: unknown) =>
      e instanceof RenderFailure && e.code === "input_unavailable",
  );
  job.recipe.doc.layers[1]!.content = {
    kind: "image",
    assetRef: "http://127.0.0.1/private",
    aspectRatio: 1,
  };
  await assert.rejects(renderImage(job, buffers));
});
test("required replacement fields must be present even when the author provided example content", async () => {
  const { job, buffers } = await sample();
  job.recipe.slots.push({
    id: "signature",
    kind: "text",
    label: "你的署名",
    required: true,
  });
  job.recipe.doc.layers[1]!.content = {
    kind: "text",
    text: "作者示例",
    textSlotId: "signature",
    fontId: "sans",
    fontSizeRatio: 0.1,
    color: "#ffffff",
    letterSpacing: 0,
  };
  for (const value of [undefined, "", " \n "]) {
    job.slotValues = {
      base: job.slotValues.base!,
      ...(value === undefined ? {} : { signature: value }),
    };
    await assert.rejects(
      renderImage(job, buffers),
      (e: unknown) =>
        e instanceof RenderFailure && e.code === "input_unavailable",
    );
  }
});
test("render deadline closes the browser instead of leaving an unbounded renderer", async () => {
  const { job, buffers } = await sample();
  await assert.rejects(
    renderImage(job, buffers, undefined, 1),
    (e: unknown) => e instanceof RenderFailure && e.code === "render_timeout",
  );
});

async function painted(
  width: number,
  height: number,
  operations: PaintOperation[],
  halves?: [string, string],
) {
  const { job } = await sample();
  const input = halves
    ? await sharp({
        create: { width, height, channels: 4, background: halves[0] },
      })
        .composite([
          {
            input: await sharp({
              create: {
                width: width / 2,
                height,
                channels: 4,
                background: halves[1],
              },
            })
              .png()
              .toBuffer(),
            left: width / 2,
            top: 0,
          },
        ])
        .webp({ lossless: true })
        .toBuffer()
    : await sharp({
        create: { width, height, channels: 4, background: "#224466" },
      })
        .webp({ lossless: true })
        .toBuffer();
  job.width = width;
  job.height = height;
  const material = job.materials[0]!;
  material.bytes = input.length;
  material.sha256 = createHash("sha256").update(input).digest("hex");
  job.recipe.doc.layers[1]!.content = {
    kind: "paint",
    version: 1,
    baseLayerId: job.recipe.doc.layers[0]!.id,
    authoredWidth: 1200,
    authoredHeight: 800,
    operations,
  };
  job.recipe.doc.layers[1]!.transform = job.recipe.doc.layers[0]!.transform;
  const png = await renderImage(job, new Map([[material.id, input]]));
  const { data, info } = await sharp(png)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  assert.equal(info.width, width);
  assert.equal(info.height, height);
  return (x: number, y: number) => [
    ...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4),
  ];
}
test("blur replays against each new image and aspect ratio, with no author pixels in the output", async () => {
  const operations: PaintOperation[] = [
    {
      kind: "stroke",
      tool: "blur",
      color: "#000000",
      alphaLock: false,
      sizeRatio: 0.2,
      points: [
        [0.1, 0.5],
        [0.9, 0.5],
      ],
    },
  ];
  const author = await painted(240, 160, operations, ["#ff0000", "#0000ff"]);
  const authorEdge = author(119, 80);
  assert.ok(authorEdge[0]! > 40 && authorEdge[0]! < 220 && authorEdge[2]! > 40);
  assert.equal(authorEdge[1], 0);
  const buyer = await painted(160, 240, operations, ["#00ff00", "#ffff00"]);
  const buyerEdge = buyer(79, 120);
  assert.ok(buyerEdge[0]! > 40 && buyerEdge[0]! < 220);
  assert.deepEqual(buyerEdge.slice(1), [255, 0, 255]);
  assert.deepEqual(buyer(79, 10), [0, 255, 0, 255]);
});
test("paint fill, contour and eraser replay in order at output resolution", async () => {
  const stroke: PaintOperation = {
    kind: "stroke",
    tool: "brush",
    color: "#ff0000",
    alphaLock: false,
    sizeRatio: 0.2,
    points: [
      [0.2, 0.3],
      [0.8, 0.3],
    ],
  };
  const pixel = await painted(200, 200, [
    stroke,
    { kind: "fill", color: "#00ff00" },
    { kind: "outline", color: "#ffffff", sizeRatio: 0.1 },
    {
      ...stroke,
      tool: "eraser",
      sizeRatio: 0.05,
      points: [
        [0.5, 0],
        [0.5, 1],
      ],
    },
  ]);
  assert.deepEqual(pixel(60, 60), [0, 255, 0, 255]);
  assert.deepEqual(pixel(60, 35), [255, 255, 255, 255]);
  assert.deepEqual(pixel(100, 60), [34, 68, 102, 255]);
  assert.deepEqual(pixel(100, 160), [34, 68, 102, 255]);
});
test("alpha lock does not expand coverage, and clear discards earlier operations", async () => {
  const stroke: PaintOperation = {
    kind: "stroke",
    tool: "brush",
    color: "#ff0000",
    alphaLock: false,
    sizeRatio: 0.2,
    points: [
      [0.3, 0.5],
      [0.7, 0.5],
    ],
  };
  const locked = await painted(200, 200, [
    stroke,
    {
      ...stroke,
      alphaLock: true,
      color: "#0000ff",
      sizeRatio: 0.05,
      points: [
        [0, 0.5],
        [1, 0.5],
      ],
    },
  ]);
  assert.deepEqual(locked(100, 100), [0, 0, 255, 255]);
  assert.deepEqual(locked(10, 100), [34, 68, 102, 255]);
  assert.deepEqual(locked(100, 110), [255, 0, 0, 255]);
  const cleared = await painted(200, 200, [stroke, { kind: "clear" }]);
  assert.deepEqual(cleared(100, 100), [34, 68, 102, 255]);
});
