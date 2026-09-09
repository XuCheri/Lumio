import assert from "node:assert/strict";
import test from "node:test";
import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { compileFlow, type WatermarkRenderClaim } from "@lumio/shared";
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
test("render deadline closes the browser instead of leaving an unbounded renderer", async () => {
  const { job, buffers } = await sample();
  await assert.rejects(
    renderImage(job, buffers, undefined, 1),
    (e: unknown) => e instanceof RenderFailure && e.code === "render_timeout",
  );
});
