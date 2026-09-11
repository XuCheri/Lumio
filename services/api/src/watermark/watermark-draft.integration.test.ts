import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient } from "@prisma/client";
import sharp from "sharp";
import {
  DeleteBucketPolicyCommand,
  PutBucketPolicyCommand,
} from "@aws-sdk/client-s3";
import {
  compileFlow,
  DEFAULT_TEST_SIZES,
  WatermarkDraftView,
  WatermarkDraftPage,
  WatermarkMaterialView,
  type WatermarkRecipe,
  type SaveWatermarkDraftInput,
} from "@lumio/shared";
import { configureHttp } from "../http";
import { postgresIntegrationEnabled } from "../testing/postgres";
import { createObjectStoreFixture } from "../testing/object-store-fixture";
import {
  ObjectStorage,
  objectClient,
  unsignedObjectUrl,
} from "../storage/object-storage";

function recipe(ref?: string): WatermarkRecipe {
  const flow = compileFlow(
    { schemaVersion: 1, canvas: {}, layers: [] },
    {
      id: "temp",
      title: "流程",
      sellerId: "user",
      sellerName: "我",
      coverUrl: "",
    },
  );
  const base = flow.doc.layers[0]!;
  flow.doc.layers.push({
    ...base,
    id: "watermark",
    name: "测试水印",
    locked: false,
    opacity: 0.7,
    content: ref
      ? {
          kind: "raster",
          assetRef: ref,
          authoredWidth: 48,
          authoredHeight: 32,
          alphaLocked: true,
        }
      : {
          kind: "text",
          text: "原创署名",
          fontId: "sans",
          fontSizeRatio: 0.1,
          color: "#ffffff",
          letterSpacing: 0,
        },
  });
  return {
    editorVersion: "1.0.0",
    doc: flow.doc,
    slots: flow.slots,
    standardTestSizes: DEFAULT_TEST_SIZES,
    canvasSize: null,
  };
}

test(
  "PostgreSQL + HTTP + private object store: user watermark drafts",
  { skip: !postgresIntegrationEnabled() },
  async (t) => {
    const store = await createObjectStoreFixture();
    Object.assign(process.env, store.env);
    const { AppModule } = await import("../app.module");
    const app = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    const prisma = new PrismaClient();
    const a = await prisma.user.create({ data: { nickname: "草稿作者A" } });
    const b = await prisma.user.create({ data: { nickname: "草稿作者B" } });
    t.after(async () => {
      try {
        await app.close();
        const where = { userId: { in: [a.id, b.id] } };
        await prisma.watermarkDraftMaterial.deleteMany({ where });
        await prisma.watermarkDraftRevision.deleteMany({ where });
        await prisma.watermarkDraft.deleteMany({ where });
        await prisma.watermarkMaterial.deleteMany({ where });
        await prisma.user.deleteMany({ where: { id: { in: [a.id, b.id] } } });
      } finally {
        await prisma.$disconnect();
        await store.cleanup();
      }
    });
    configureHttp(app);
    await app.listen(0, "127.0.0.1");
    const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api/me/watermark`;
    const jwt = app.get(JwtService);
    const tokenA = jwt.sign({ sub: a.id, typ: "access" });
    const tokenB = jwt.sign({ sub: b.id, typ: "access" });
    const request = (path: string, init: RequestInit = {}, token = tokenA) =>
      fetch(base + path, {
        ...init,
        headers: {
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...init.headers,
        },
      });
    const save = async (
      id: string,
      input: unknown,
      status = 200,
      token = tokenA,
    ) => {
      const response = await request(
        `/drafts/${id}`,
        {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(input),
        },
        token,
      );
      const value = await response.json();
      assert.equal(response.status, status, JSON.stringify(value));
      return value as WatermarkDraftView;
    };
    const draftId = randomUUID();
    const initial: SaveWatermarkDraftInput = {
      requestId: randomUUID(),
      revision: 0,
      title: "我的私有水印",
      status: "draft",
      recipe: recipe(),
    };
    let current: WatermarkDraftView;
    const image = await sharp({
      create: {
        width: 48,
        height: 32,
        channels: 4,
        background: { r: 130, g: 40, b: 200, alpha: 0.35 },
      },
    })
      .png()
      .toBuffer();
    const upload = (id: string, bytes = image, token = tokenA) => {
      const form = new FormData();
      form.append(
        "file",
        new Blob([new Uint8Array(bytes)], { type: "image/png" }),
        "签名.png",
      );
      return request(`/materials/${id}`, { method: "PUT", body: form }, token);
    };
    const assetId = randomUUID(),
      assetRef = `wm-asset:${assetId}`;

    await t.test("authentication and strict inputs", async () => {
      assert.equal((await request("/drafts", {}, "")).status, 401);
      assert.equal((await request("/drafts?page=-1")).status, 400);
      await save(draftId, { ...initial, ownerId: b.id }, 400);
      await save(draftId, { ...initial, status: "live" }, 400);
      await save(
        draftId,
        { ...initial, recipe: recipe("https://127.0.0.1/private.png") },
        400,
      );
      await save("invalid", initial, 400);
    });
    await t.test(
      "create, immutable revision, replay and account isolation",
      async () => {
        current = await save(draftId, initial);
        assert.equal(current.revision, 1);
        assert.equal((await save(draftId, initial)).revision, 1);
        assert.equal(
          await prisma.watermarkDraftRevision.count({ where: { draftId } }),
          1,
        );
        await save(draftId, { ...initial, title: "changed replay" }, 409);
        assert.equal(
          (await request(`/drafts/${draftId}`, {}, tokenB)).status,
          404,
        );
        await save(
          draftId,
          { ...initial, requestId: randomUUID() },
          404,
          tokenB,
        );
        const response = await request("/drafts");
        assert.equal(response.headers.get("cache-control"), "no-store");
        const list = WatermarkDraftPage.parse(await response.json());
        assert.equal(list.items[0]!.title, initial.title);
        assert.equal("recipe" in list.items[0]!, false);
        assert.equal(
          WatermarkDraftPage.parse(
            await (await request("/drafts", {}, tokenB)).json(),
          ).total,
          0,
        );
      },
    );
    await t.test(
      "simultaneous writes preserve one version and reject stale changes",
      async () => {
        const input = { ...initial, revision: 1, title: "云端第二版" };
        const responses = await Promise.all(
          [1, 2].map(() =>
            request(`/drafts/${draftId}`, {
              method: "PUT",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ ...input, requestId: randomUUID() }),
            }),
          ),
        );
        assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
        current = WatermarkDraftView.parse(
          await responses.find((r) => r.status === 200)!.json(),
        );
        assert.equal(current.revision, 2);
        assert.equal(
          await prisma.watermarkDraftRevision.count({ where: { draftId } }),
          2,
        );
        await save(draftId, initial, 409);
        const first = await prisma.watermarkDraftRevision.findUniqueOrThrow({
          where: { draftId_revision: { draftId, revision: 1 } },
        });
        assert.equal(first.title, initial.title);
      },
    );
    await t.test(
      "private normalized upload is idempotent, preserves alpha and never exposes a storage key",
      async () => {
        const response = await upload(assetId);
        const raw = await response.json();
        assert.equal(response.status, 200, JSON.stringify(raw));
        const body = WatermarkMaterialView.parse(raw);
        assert.equal(body.ref, assetRef);
        assert.equal(body.mime, "image/webp");
        assert.equal("objectKey" in body, false);
        assert.deepEqual(await (await upload(assetId)).json(), body);
        assert.equal(
          await prisma.watermarkMaterial.count({ where: { id: assetId } }),
          1,
        );
        const row = await prisma.watermarkMaterial.findUniqueOrThrow({
          where: { id: assetId },
        });
        assert.equal(
          (await fetch(unsignedObjectUrl(store.config, row.objectKey))).status,
          403,
        );
        assert.equal(
          (await request(`/materials/${assetId}/content`, {}, tokenB)).status,
          404,
        );
        const imageResponse = await request(`/materials/${assetId}/content`);
        assert.equal(imageResponse.status, 200);
        assert.equal(imageResponse.headers.get("cache-control"), "no-store");
        const content = Buffer.from(await imageResponse.arrayBuffer());
        const metadata = await sharp(content).metadata();
        assert.equal(metadata.hasAlpha, true);
        const { data } = await sharp(content)
          .raw()
          .toBuffer({ resolveWithObject: true });
        assert.ok(data[3]! > 0 && data[3]! < 255);
        const other = await sharp({
          create: { width: 10, height: 10, channels: 3, background: "red" },
        })
          .png()
          .toBuffer();
        assert.equal((await upload(assetId, other)).status, 409);
        assert.equal((await upload(assetId, image, tokenB)).status, 404);
        assert.equal(
          (await upload(randomUUID(), Buffer.from("<svg/>"))).status,
          400,
        );
      },
    );
    await t.test(
      "material ownership is checked by API and by composite database foreign keys",
      async () => {
        const foreign = {
          ...initial,
          requestId: randomUUID(),
          recipe: recipe(assetRef),
        };
        const bDraft = randomUUID();
        await save(bDraft, foreign, 400, tokenB);
        await save(
          bDraft,
          { ...initial, requestId: randomUUID() },
          200,
          tokenB,
        );
        const bVersion = await prisma.watermarkDraftRevision.findFirstOrThrow({
          where: { draftId: bDraft },
        });
        await assert.rejects(
          prisma.watermarkDraftMaterial.create({
            data: {
              revisionId: bVersion.id,
              materialId: assetId,
              userId: b.id,
            },
          }),
          (e: unknown) =>
            !!e && typeof e === "object" && "code" in e && e.code === "P2003",
        );
        current = await save(draftId, {
          ...initial,
          requestId: randomUUID(),
          revision: current.revision,
          recipe: recipe(assetRef),
        });
        assert.equal(
          await prisma.watermarkDraftMaterial.count({
            where: { materialId: assetId },
          }),
          1,
        );
        assert.equal(
          JSON.stringify(current.recipe).includes("data:image"),
          false,
        );
      },
    );
    await t.test(
      "an interrupted object write remains retryable without creating a usable broken material",
      async () => {
        const storage = app.get(ObjectStorage),
          original = storage.putPrivate.bind(storage);
        const failedId = randomUUID();
        storage.putPrivate = async (key, bytes, mime) => {
          if (key.includes(failedId) && key.endsWith("image.webp"))
            throw new Error("synthetic object failure");
          return original(key, bytes, mime);
        };
        try {
          assert.equal((await upload(failedId)).status, 500);
        } finally {
          storage.putPrivate = original;
        }
        assert.equal(
          (
            await prisma.watermarkMaterial.findUniqueOrThrow({
              where: { id: failedId },
            })
          ).status,
          "failed",
        );
        assert.equal(
          (await request(`/materials/${failedId}/content`)).status,
          404,
        );
        await save(
          randomUUID(),
          {
            ...initial,
            requestId: randomUUID(),
            recipe: recipe(`wm-asset:${failedId}`),
          },
          400,
        );
        assert.equal((await upload(failedId)).status, 200);
        assert.equal(
          (
            await prisma.watermarkMaterial.findUniqueOrThrow({
              where: { id: failedId },
            })
          ).status,
          "ready",
        );
      },
    );
    await t.test(
      "a public bucket policy blocks both uploading and private reads",
      async () => {
        const client = objectClient(store.config);
        try {
          await client.send(
            new PutBucketPolicyCommand({
              Bucket: store.config.bucket,
              Policy: JSON.stringify({
                Version: "2012-10-17",
                Statement: [
                  {
                    Effect: "Allow",
                    Principal: "*",
                    Action: ["s3:GetObject"],
                    Resource: [`arn:aws:s3:::${store.config.bucket}/*`],
                  },
                ],
              }),
            }),
          );
          assert.equal(
            (await request(`/materials/${assetId}/content`)).status,
            503,
          );
          const blockedId = randomUUID();
          assert.equal((await upload(blockedId)).status, 503);
          assert.equal(
            (
              await prisma.watermarkMaterial.findUniqueOrThrow({
                where: { id: blockedId },
              })
            ).status,
            "failed",
          );
        } finally {
          await client.send(
            new DeleteBucketPolicyCommand({ Bucket: store.config.bucket }),
          );
          client.destroy();
        }
      },
    );
    await t.test(
      "archive and restore retain recipe and historical material bindings",
      async () => {
        const archived = await save(draftId, {
          ...initial,
          requestId: randomUUID(),
          revision: current.revision,
          status: "archived",
          recipe: current.recipe,
        });
        assert.equal(
          WatermarkDraftPage.parse(await (await request("/drafts")).json())
            .total,
          0,
        );
        assert.equal(
          WatermarkDraftPage.parse(
            await (await request("/drafts?status=archived")).json(),
          ).items[0]!.id,
          draftId,
        );
        current = await save(draftId, {
          ...initial,
          requestId: randomUUID(),
          revision: archived.revision,
          recipe: current.recipe,
        });
        assert.equal(current.status, "draft");
        assert.ok(
          (await prisma.watermarkDraftMaterial.count({
            where: { materialId: assetId },
          })) >= 3,
        );
      },
    );
    await t.test(
      "a failing revision write rolls back the draft and its material links",
      async () => {
        const name = `wm_fail_${randomUUID().replaceAll("-", "")}`;
        const before = await prisma.watermarkDraft.findUniqueOrThrow({
          where: { id: draftId },
        });
        const versions = await prisma.watermarkDraftRevision.count({
          where: { draftId },
        });
        await prisma.$executeRawUnsafe(
          `CREATE FUNCTION "${name}"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic revision failure'; END $$`,
        );
        try {
          await prisma.$executeRawUnsafe(
            `CREATE TRIGGER "${name}" BEFORE INSERT ON "WatermarkDraftRevision" FOR EACH ROW WHEN (NEW."title" = '回归写入失败') EXECUTE FUNCTION "${name}"()`,
          );
          await save(
            draftId,
            {
              ...initial,
              title: "回归写入失败",
              revision: current.revision,
              requestId: randomUUID(),
              recipe: current.recipe,
            },
            500,
          );
          const after = await prisma.watermarkDraft.findUniqueOrThrow({
            where: { id: draftId },
          });
          assert.deepEqual(after, before);
          assert.equal(
            await prisma.watermarkDraftRevision.count({ where: { draftId } }),
            versions,
          );
        } finally {
          await prisma.$executeRawUnsafe(
            `DROP TRIGGER IF EXISTS "${name}" ON "WatermarkDraftRevision"`,
          );
          await prisma.$executeRawUnsafe(`DROP FUNCTION "${name}"()`);
        }
      },
    );
    await t.test(
      "an expired upload lease cannot erase a successful retry",
      async () => {
        const storage = app.get(ObjectStorage),
          original = storage.putPrivate.bind(storage);
        const id = randomUUID();
        let release!: () => void, started!: () => void;
        const blocked = new Promise<void>((resolve) => {
          release = resolve;
        });
        const entered = new Promise<void>((resolve) => {
          started = resolve;
        });
        let first = true;
        storage.putPrivate = async (key, bytes, mime) => {
          if (key.includes(id) && key.endsWith("image.webp") && first) {
            first = false;
            started();
            await blocked;
          }
          return original(key, bytes, mime);
        };
        const pending = upload(id);
        try {
          await Promise.race([
            entered,
            pending.then((response) => {
              throw new Error(
                `first upload ended before lease test: ${response.status}`,
              );
            }),
          ]);
          await prisma.watermarkMaterial.update({
            where: { id },
            data: { leaseUntil: new Date(0) },
          });
          assert.equal((await upload(id)).status, 200);
          release();
          assert.equal((await pending).status, 409);
          assert.equal((await request(`/materials/${id}/content`)).status, 200);
          assert.equal(
            (
              await prisma.watermarkMaterial.findUniqueOrThrow({
                where: { id },
              })
            ).status,
            "ready",
          );
        } finally {
          release();
          await pending;
          storage.putPrivate = original;
        }
      },
    );
    await t.test(
      "larger UTF-8 recipes survive HTTP parsing without inline image storage",
      async () => {
        const large = recipe();
        const layer = large.doc.layers[1]!;
        large.doc.layers.push(
          ...Array.from({ length: 50 }, (_, i) => ({
            ...layer,
            id: `text-${i}`,
            content: {
              kind: "text" as const,
              text: "汉".repeat(2000),
              fontId: "sans",
              fontSizeRatio: 0.1,
              color: "#fff",
              letterSpacing: 0,
            },
          })),
        );
        assert.ok(Buffer.byteLength(JSON.stringify(large)) > 100000);
        const result = await save(randomUUID(), {
          ...initial,
          requestId: randomUUID(),
          recipe: large,
        });
        assert.equal(result.recipe.doc.layers.length, 52);
      },
    );
    await t.test(
      "replayable strokes persist without base pixels and legacy paint seeds retain ownership checks",
      async () => {
        const value = recipe();
        value.doc.layers[1]!.content = {
          kind: "paint",
          version: 1,
          baseLayerId: value.doc.layers[0]!.id,
          authoredWidth: 1200,
          authoredHeight: 800,
          seedAssetRef: assetRef,
          operations: [
            {
              kind: "stroke",
              tool: "blur",
              alphaLock: false,
              color: "#000000",
              sizeRatio: 0.08,
              points: [
                [0.2, 0.5],
                [0.8, 0.5],
              ],
            },
          ],
        };
        const fields = { ...initial, requestId: randomUUID(), recipe: value };
        const paintId = randomUUID();
        const stored = await save(paintId, fields);
        assert.deepEqual(stored.recipe, value);
        const revision = await prisma.watermarkDraftRevision.findFirstOrThrow({
          where: { draftId: paintId },
        });
        const bindings = await prisma.watermarkDraftMaterial.findMany({
          where: { revisionId: revision.id },
        });
        assert.deepEqual(
          bindings.map((row) => row.materialId),
          [assetId],
        );
        await save(
          randomUUID(),
          { ...fields, requestId: randomUUID() },
          400,
          tokenB,
        );
        assert.equal(
          (await request(`/drafts/${paintId}`, {}, tokenB)).status,
          404,
        );
        for (const patch of [
          { seedAssetRef: "http://127.0.0.1/private.png" },
          { baseLayerId: "watermark" },
          { baseAssetRef: "data:image/png;base64,AA==" },
          {
            operations: [
              {
                kind: "stroke",
                tool: "blur",
                alphaLock: false,
                color: "#000000",
                sizeRatio: 0.08,
                points: [[1.1, 0.5]],
              },
            ],
          },
        ]) {
          const invalid = structuredClone(value);
          Object.assign(invalid.doc.layers[1]!.content!, patch);
          const rejectedId = randomUUID();
          await save(
            rejectedId,
            { ...fields, requestId: randomUUID(), recipe: invalid },
            400,
          );
          assert.equal(
            await prisma.watermarkDraft.count({ where: { id: rejectedId } }),
            0,
          );
        }
      },
    );
    await t.test(
      "deleted accounts cannot fetch, save or retrieve their material",
      async () => {
        await prisma.user.update({
          where: { id: a.id },
          data: { deletedAt: new Date() },
        });
        assert.equal((await request("/drafts")).status, 401);
        assert.equal(
          (await request(`/materials/${assetId}/content`)).status,
          401,
        );
        await save(
          draftId,
          { ...initial, revision: current.revision, requestId: randomUUID() },
          401,
        );
      },
    );
  },
);
