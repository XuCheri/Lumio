import "reflect-metadata";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { NestFactory } from "@nestjs/core";
import { ServiceUnavailableException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { PrismaClient } from "@prisma/client";
import {
  GetObjectCommand,
  ListObjectsV2Command,
  PutBucketPolicyCommand,
  DeleteBucketPolicyCommand,
} from "@aws-sdk/client-s3";
import sharp from "sharp";
import {
  type ArtworkMediaView,
  type ArtworkUploadView,
  ARTWORK_MAX_BYTES,
} from "@lumio/shared";
import { configureHttp } from "../http";
import {
  ADMIN_TEST_PASSWORD,
  createAdminFixture,
} from "../testing/admin-fixture";
import { createGachaFixture } from "../testing/gacha-fixture";
import { createObjectStoreFixture } from "../testing/object-store-fixture";
import { postgresIntegrationEnabled } from "../testing/postgres";
import {
  ObjectStorage,
  objectClient,
  unsignedObjectUrl,
  signObject,
} from "../storage/object-storage";
import { artworkObjectKeys } from "./artwork-media.service";

test(
  "PostgreSQL + HTTP + MinIO: 私有母版上传、版本切换与故障恢复",
  { skip: !postgresIntegrationEnabled(), timeout: 180_000 },
  async (t) => {
    const store = await createObjectStoreFixture();
    Object.assign(process.env, store.env);
    const prisma = new PrismaClient();
    const admins = await createAdminFixture(prisma);
    const gacha = await createGachaFixture(prisma);
    const client = objectClient(store.config);
    const { AppModule } = await import("../app.module");
    const app = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    t.after(async () => {
      try {
        await app.close();
        await gacha.cleanup();
        await admins.cleanup();
      } finally {
        client.destroy();
        await prisma.$disconnect();
        await store.cleanup();
      }
    });
    configureHttp(app);
    await app.listen(0, "127.0.0.1");
    const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api`;
    const origin = "http://127.0.0.1:3002";
    let owner = "",
      viewer = "";
    const productId = randomUUID();
    const path = `/admin/artworks/${productId}/media`;
    const storage = app.get(ObjectStorage);
    const token = app
      .get(JwtService)
      .sign({ sub: gacha.userId, typ: "access" });
    const image = await sharp(randomBytes(1024 * 1024 * 3), {
      raw: { width: 1024, height: 1024, channels: 3 },
    })
      .png()
      .toBuffer();
    const smallImage = await sharp({
      create: { width: 80, height: 120, channels: 4, background: "#11aacc" },
    })
      .png()
      .toBuffer();
    const request = async <T = ArtworkUploadView>(
      url: string,
      expected = 200,
      init: RequestInit = {},
    ) => {
      const response = await fetch(base + url, {
        ...init,
        headers: { cookie: owner, ...init.headers },
      });
      const body = (await response.json()) as T;
      assert.equal(
        response.status,
        expected,
        `${url}: ${response.status === 200 || response.status === 201 ? "success" : JSON.stringify(body)}`,
      );
      if (response.ok)
        assert.equal(response.headers.get("cache-control"), "no-store");
      return { body, response };
    };
    const json = (body: object) => ({
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const media = async () => (await request<ArtworkMediaView>(path)).body;
    const form = (id: string, revision: number, bytes: Buffer = smallImage) => {
      const body = new FormData();
      body.append("requestId", id);
      body.append("revision", String(revision));
      body.append(
        "file",
        new Blob([new Uint8Array(bytes)], { type: "image/png" }),
        "测试母版.png",
      );
      return body;
    };
    const upload = (
      id: string,
      revision: number,
      expected = 201,
      bytes = smallImage,
      headers: Record<string, string> = {},
    ) =>
      request(path, expected, {
        method: "POST",
        headers: { origin, ...headers },
        body: form(id, revision, bytes),
      });
    const objects = async (id: string) =>
      (
        await client.send(
          new ListObjectsV2Command({
            Bucket: store.config.bucket,
            Prefix: `private/artworks/${productId}/${id}/`,
          }),
        )
      ).Contents ?? [];
    const read = async (key: string) =>
      Buffer.from(
        await (
          await client.send(
            new GetObjectCommand({ Bucket: store.config.bucket, Key: key }),
          )
        ).Body!.transformToByteArray(),
      );
    const initialId = randomUUID();

    await t.test(
      "真实后台身份和来源保护，匿名／App／viewer 无法上传",
      async () => {
        for (const role of ["owner", "viewer"] as const) {
          const { response } = await request("/admin/auth/login", 200, {
            ...json({
              username: admins[role].username,
              password: ADMIN_TEST_PASSWORD,
            }),
            headers: { origin, "content-type": "application/json", cookie: "" },
          });
          const cookie = response.headers.get("set-cookie")!.split(";")[0]!;
          if (role === "owner") owner = cookie;
          else viewer = cookie;
        }
        await request(
          "/admin/artworks",
          201,
          json({
            id: productId,
            title: "上传回归作品",
            category: "illustration",
            adminNotes: "",
          }),
        );
        await request(path, 401, { headers: { cookie: "" } });
        await upload(initialId, 0, 401, smallImage, {
          cookie: "",
          authorization: `Bearer ${token}`,
        });
        await upload(initialId, 0, 403, smallImage, { cookie: viewer });
        await upload(initialId, 0, 403, smallImage, {
          origin: "https://invalid.test",
        });
        await request(path, 200, { headers: { cookie: viewer } });
        assert.equal(
          await prisma.artworkUpload.count({ where: { productId } }),
          0,
        );
      },
    );
    await t.test(
      "真实 3 MB 图片入私有存储，原字节与摘要一致，预览可解码且隔离下载",
      async () => {
        assert.ok(image.length > 3 * 1024 * 1024);
        const { body } = await upload(initialId, 0, 201, image);
        assert.equal(body.status, "ready");
        assert.equal(body.current, true);
        assert.equal(body.fileName, "测试母版.png");
        assert.equal(body.bytes, image.length);
        assert.equal(
          body.sha256,
          createHash("sha256").update(image).digest("hex"),
        );
        const record = await prisma.artworkUpload.findUniqueOrThrow({
          where: { id: initialId },
        });
        const keys = artworkObjectKeys(record);
        assert.deepEqual(await read(keys.original), image);
        const preview = await read(keys.preview);
        const decoded = await sharp(preview).metadata();
        assert.deepEqual([decoded.width, decoded.height], [640, 640]);
        assert.deepEqual(
          [body.previewWidth, body.previewHeight],
          [decoded.width, decoded.height],
        );
        assert.equal(decoded.format, "webp");
        assert.equal((await objects(initialId)).length, 2);
        for (const key of [keys.original, keys.preview])
          assert.equal(
            (await fetch(unsignedObjectUrl(store.config, key))).status,
            403,
          );
        const previewResponse = await fetch(
          base + body.previewUrl!.replace(/^\/api/, ""),
          { headers: { cookie: viewer } },
        );
        assert.equal(previewResponse.status, 200);
        assert.equal(previewResponse.headers.get("content-type"), "image/webp");
        assert.equal(previewResponse.headers.get("cache-control"), "no-store");
        assert.equal(
          previewResponse.headers.get("x-content-type-options"),
          "nosniff",
        );
        assert.deepEqual(
          Buffer.from(await previewResponse.arrayBuffer()),
          preview,
        );
        await request(`${path}/${initialId}/preview`, 401, {
          headers: { cookie: "" },
        });
        const entitlement = await prisma.entitlement.create({
          data: {
            userId: gacha.userId,
            productId,
            title: "测试权益",
            deliveryType: "image",
            license: "personal",
            thumbUrl: "",
            traceId: randomUUID(),
          },
        });
        await request(`/me/entitlements/${entitlement.id}/download`, 404, {
          headers: { authorization: `Bearer ${token}` },
        });
        await prisma.entitlement.delete({ where: { id: entitlement.id } });
        assert.equal((await media()).revision, 1);
        // Exercise the SDK-signed URL against actual storage, without exposing this to the App.
        const signed = await signObject(store.config, keys.preview, 60);
        assert.equal((await fetch(signed.url)).status, 200);
      },
    );
    await t.test(
      "重复提交不生成新文件或重复完成审计；更新母版保留旧版，陈旧请求不覆盖",
      async () => {
        await upload(initialId, 0, 201, image);
        await upload(initialId, 0, 409, smallImage);
        assert.equal(
          await prisma.adminAuditLog.count({
            where: { targetId: productId, action: "artwork.upload_complete" },
          }),
          1,
        );
        const replacementId = randomUUID();
        await upload(replacementId, 1);
        const current = await media();
        assert.equal(current.revision, 2);
        assert.equal(current.current?.id, replacementId);
        assert.equal(
          current.uploads.find((row) => row.id === initialId)?.current,
          false,
        );
        await upload(randomUUID(), 1, 409);
        const replay = (await upload(initialId, 0, 201, image)).body;
        assert.equal(replay.current, false);
        assert.equal((await media()).current?.id, replacementId);
        assert.equal((await objects(initialId)).length, 2);
        await request(`${path}/${initialId}`, 409, {
          method: "DELETE",
          headers: { origin },
        });
      },
    );
    await t.test(
      "大小、类型、损坏内容及表单字段受限，拒绝不会创建上传或对象",
      async () => {
        const count = await prisma.artworkUpload.count({
          where: { productId },
        });
        for (const bytes of [
          Buffer.from("pretend png"),
          smallImage.subarray(0, 48),
          Buffer.from("<svg><script/></svg>"),
          Buffer.alloc(0),
        ])
          await upload(randomUUID(), 2, 400, bytes);
        await upload(randomUUID(), 2, 413, Buffer.alloc(ARTWORK_MAX_BYTES + 1));
        const missing = new FormData();
        missing.append("requestId", randomUUID());
        missing.append("revision", "2");
        await request(path, 400, {
          method: "POST",
          headers: { origin },
          body: missing,
        });
        const extra = form(randomUUID(), 2);
        extra.append("storageKey", "raw/master.png");
        await request(path, 400, {
          method: "POST",
          headers: { origin },
          body: extra,
        });
        await upload("invalid", 2, 400);
        assert.equal(
          await prisma.artworkUpload.count({ where: { productId } }),
          count,
        );
      },
    );
    await t.test(
      "存储失败保留可恢复意图，重试成功；审计提交失败不会切换当前母版",
      async () => {
        const originalPut = storage.putPrivate.bind(storage);
        const failedId = randomUUID();
        const previous = (await media()).current!.id;
        storage.putPrivate = async (key, bytes, mime) => {
          if (key.endsWith("/preview.webp"))
            throw new ServiceUnavailableException("injected storage failure");
          await originalPut(key, bytes, mime);
        };
        try {
          await upload(failedId, 2, 503);
        } finally {
          storage.putPrivate = originalPut;
        }
        assert.equal((await media()).current!.id, previous);
        assert.equal(
          (
            await prisma.artworkUpload.findUniqueOrThrow({
              where: { id: failedId },
            })
          ).status,
          "failed",
        );
        assert.equal(
          await prisma.fileVariant.count({
            where: { artworkUploadId: failedId },
          }),
          0,
        );
        assert.ok((await objects(failedId)).length > 0);
        await upload(failedId, 2);
        assert.equal((await media()).revision, 3);
        const trigger = `upload_fail_${randomUUID().replaceAll("-", "")}`;
        await prisma.$executeRawUnsafe(
          `CREATE FUNCTION "${trigger}"() RETURNS trigger AS $$ BEGIN IF NEW."targetId" = '${productId}' AND NEW.action = 'artwork.upload_complete' THEN RAISE EXCEPTION 'test audit failure'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql`,
        );
        await prisma.$executeRawUnsafe(
          `CREATE TRIGGER "${trigger}" BEFORE INSERT ON "AdminAuditLog" FOR EACH ROW EXECUTE FUNCTION "${trigger}"()`,
        );
        const failedCommit = randomUUID();
        try {
          await upload(failedCommit, 3, 500);
        } finally {
          await prisma.$executeRawUnsafe(
            `DROP TRIGGER "${trigger}" ON "AdminAuditLog"`,
          );
          await prisma.$executeRawUnsafe(`DROP FUNCTION "${trigger}"()`);
        }
        assert.equal((await media()).current!.id, failedId);
        assert.equal(
          await prisma.fileVariant.count({
            where: { artworkUploadId: failedCommit },
          }),
          0,
        );
        await request(`${path}/${failedCommit}`, 200, {
          method: "DELETE",
          headers: { origin },
        });
        await request(`${path}/${failedCommit}`, 200, {
          method: "DELETE",
          headers: { origin },
        });
        assert.equal((await objects(failedCommit)).length, 0);
        await upload(failedCommit, 3, 409);
      },
    );
    await t.test(
      "上传中可读取旧母版；同编号并发拒绝，作品归档后不能切换成品",
      async () => {
        const id = randomUUID();
        const previous = (await media()).current!.id;
        const originalPut = storage.putPrivate.bind(storage);
        let release!: () => void, ready!: () => void;
        const gate = new Promise<void>((resolve) => {
          release = resolve;
        });
        const entered = new Promise<void>((resolve) => {
          ready = resolve;
        });
        storage.putPrivate = async (key, bytes, mime) => {
          if (key.includes(id) && key.includes("/original.")) {
            ready();
            await gate;
          }
          await originalPut(key, bytes, mime);
        };
        const sending = upload(id, 3, 409);
        try {
          await Promise.race([entered, sending]);
          assert.equal((await media()).current!.id, previous);
          await upload(id, 3, 409);
          await prisma.product.update({
            where: { id: productId },
            data: { managementStatus: "archived" },
          });
        } finally {
          release();
          await sending;
          storage.putPrivate = originalPut;
        }
        assert.equal((await media()).current!.id, previous);
        assert.equal(
          await prisma.fileVariant.count({ where: { artworkUploadId: id } }),
          0,
        );
        await upload(randomUUID(), 3, 409);
        await prisma.product.update({
          where: { id: productId },
          data: { managementStatus: "draft" },
        });
        await request(`${path}/${id}`, 200, {
          method: "DELETE",
          headers: { origin },
        });
      },
    );
    await t.test(
      "公有策略在探针阶段拒绝，不上传原图；已存在引用及缺配置均拒绝",
      async () => {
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
        const id = randomUUID();
        try {
          await upload(id, 3, 503);
        } finally {
          await client.send(
            new DeleteBucketPolicyCommand({ Bucket: store.config.bucket }),
          );
        }
        assert.equal(
          (await objects(id)).some((row) => row.Key?.includes("/original.")),
          false,
        );
        await request(`${path}/${id}`, 200, {
          method: "DELETE",
          headers: { origin },
        });
        const config = app.get(ConfigService);
        const secret = config.get("S3_SECRET_KEY");
        config.set("S3_SECRET_KEY", "");
        try {
          assert.equal((await media()).storageConfigured, false);
          await upload(randomUUID(), 3, 503);
        } finally {
          config.set("S3_SECRET_KEY", secret);
        }
        const item = await prisma.poolItem.findFirstOrThrow({
          where: { versionId: gacha.versionId },
        });
        await prisma.poolItem.update({
          where: { id: item.id },
          data: { productId },
        });
        try {
          await upload(randomUUID(), 3, 409);
        } finally {
          await prisma.poolItem.update({
            where: { id: item.id },
            data: { productId: item.productId },
          });
        }
        const legacyForm = form(randomUUID(), 0);
        await request(`/admin/artworks/${item.productId}/media`, 409, {
          method: "POST",
          headers: { origin },
          body: legacyForm,
        });
      },
    );
    await t.test(
      "并发上传受限且仅一个版本获胜；过期处理不能覆盖恢复后的成品",
      async () => {
        const revision = (await media()).revision;
        const ids = [randomUUID(), randomUUID()];
        const originalPut = storage.putPrivate.bind(storage);
        let release!: () => void;
        let entered!: () => void;
        let count = 0;
        const gate = new Promise<void>((resolve) => {
          release = resolve;
        });
        const ready = new Promise<void>((resolve) => {
          entered = resolve;
        });
        storage.putPrivate = async (key, bytes, mime) => {
          if (
            ids.some((id) => key.includes(id)) &&
            key.includes("/original.")
          ) {
            if (++count === 2) entered();
            await gate;
          }
          await originalPut(key, bytes, mime);
        };
        const send = (id: string) =>
          fetch(base + path, {
            method: "POST",
            headers: { cookie: owner, origin },
            body: form(id, revision),
          });
        const pending = ids.map(send);
        let responses: Response[] = [];
        try {
          await Promise.race([
            ready,
            ...pending.map((p) =>
              p.then((r) => {
                throw new Error(`upload ended before gate: ${r.status}`);
              }),
            ),
          ]);
          await upload(randomUUID(), revision, 429);
        } finally {
          release();
          responses = await Promise.all(pending);
          storage.putPrivate = originalPut;
        }
        assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409]);
        const current = await media();
        assert.equal(current.revision, revision + 1);
        const loser = ids.find((id) => id !== current.current!.id)!;
        await request(`${path}/${loser}`, 200, {
          method: "DELETE",
          headers: { origin },
        });

        const retryId = randomUUID();
        let resume!: () => void, paused!: () => void;
        const pausedPromise = new Promise<void>((resolve) => {
          paused = resolve;
        });
        const resumePromise = new Promise<void>((resolve) => {
          resume = resolve;
        });
        let first = true;
        storage.putPrivate = async (key, bytes, mime) => {
          if (first && key.includes(retryId) && key.includes("/original.")) {
            first = false;
            paused();
            await resumePromise;
          }
          await originalPut(key, bytes, mime);
        };
        const stale = upload(retryId, current.revision, 409);
        try {
          await Promise.race([pausedPromise, stale]);
          await prisma.artworkUpload.update({
            where: { id: retryId },
            data: { leaseUntil: new Date(0) },
          });
          await upload(retryId, current.revision);
          assert.equal((await media()).current!.id, retryId);
        } finally {
          resume();
          await stale;
          storage.putPrivate = originalPut;
        }
        const after = await prisma.artworkUpload.findUniqueOrThrow({
          where: { id: retryId },
        });
        assert.equal(after.status, "ready");
        assert.deepEqual(
          await read(artworkObjectKeys(after).original),
          smallImage,
        );
        assert.equal(
          await prisma.adminAuditLog.count({
            where: {
              action: "artwork.upload_complete",
              details: { path: ["uploadId"], equals: retryId },
            },
          }),
          1,
        );
      },
    );
    await t.test(
      "清理后旧请求才返回时，重新标记残留并允许再次清理",
      async () => {
        const revision = (await media()).revision;
        const id = randomUUID();
        const originalPut = storage.putPrivate.bind(storage);
        let release!: () => void, entered!: () => void;
        const gate = new Promise<void>((resolve) => {
          release = resolve;
        });
        const ready = new Promise<void>((resolve) => {
          entered = resolve;
        });
        storage.putPrivate = async (key, bytes, mime) => {
          if (key.includes(id) && key.includes("/original.")) {
            entered();
            await gate;
          }
          await originalPut(key, bytes, mime);
        };
        const pending = upload(id, revision, 409);
        try {
          await Promise.race([ready, pending]);
          await prisma.artworkUpload.update({
            where: { id },
            data: { leaseUntil: new Date(0) },
          });
          await request(`${path}/${id}`, 200, {
            method: "DELETE",
            headers: { origin },
          });
          assert.equal((await objects(id)).length, 0);
        } finally {
          release();
          await pending;
          storage.putPrivate = originalPut;
        }
        assert.equal(
          (await prisma.artworkUpload.findUniqueOrThrow({ where: { id } }))
            .cleanupComplete,
          false,
        );
        assert.ok((await objects(id)).length > 0);
        await request(`${path}/${id}`, 200, {
          method: "DELETE",
          headers: { origin },
        });
        assert.equal((await objects(id)).length, 0);
        assert.equal((await media()).revision, revision);
      },
    );
    await t.test(
      "上传中撤销 owner 权限拒绝完成；清理故障可重试；跨作品绑定被数据库拒绝",
      async () => {
        const before = await media();
        const id = randomUUID();
        const originalPut = storage.putPrivate.bind(storage);
        let release!: () => void, entered!: () => void;
        const gate = new Promise<void>((resolve) => {
          release = resolve;
        });
        const ready = new Promise<void>((resolve) => {
          entered = resolve;
        });
        storage.putPrivate = async (key, bytes, mime) => {
          if (key.includes(id) && key.includes("/original.")) {
            entered();
            await gate;
          }
          await originalPut(key, bytes, mime);
        };
        const pending = upload(id, before.revision, 403);
        try {
          await Promise.race([ready, pending]);
          await prisma.adminAccount.update({
            where: { id: admins.owner.id },
            data: { role: "viewer" },
          });
        } finally {
          release();
          try {
            await pending;
          } finally {
            storage.putPrivate = originalPut;
            await prisma.adminAccount.update({
              where: { id: admins.owner.id },
              data: { role: "owner" },
            });
          }
        }
        assert.equal((await media()).current!.id, before.current!.id);
        const originalRemove = storage.remove.bind(storage);
        storage.remove = async () => {
          throw new ServiceUnavailableException("injected cleanup failure");
        };
        try {
          await request(`${path}/${id}`, 503, {
            method: "DELETE",
            headers: { origin },
          });
        } finally {
          storage.remove = originalRemove;
        }
        let record = await prisma.artworkUpload.findUniqueOrThrow({
          where: { id },
        });
        assert.equal(record.status, "discarded");
        assert.equal(record.cleanupComplete, false);
        await request(`${path}/${id}`, 200, {
          method: "DELETE",
          headers: { origin },
        });
        assert.equal((await objects(id)).length, 0);
        assert.equal(
          (await prisma.artworkUpload.findUniqueOrThrow({ where: { id } }))
            .cleanupComplete,
          true,
        );
        const other = await prisma.poolItem.findFirstOrThrow({
          where: { versionId: gacha.versionId },
        });
        assert.ok(other.productId);
        await assert.rejects(
          prisma.product.update({
            where: { id: other.productId },
            data: { currentUploadId: before.current!.id },
          }),
          { code: "P2003" },
        );
        await assert.rejects(
          prisma.fileVariant.create({
            data: {
              productId: other.productId,
              artworkUploadId: before.current!.id,
              kind: "original_master",
              storageKey: "test/invalid",
              mime: "image/png",
              bytes: 1,
            },
          }),
          { code: "P2003" },
        );
        await assert.rejects(
          prisma.fileVariant.create({
            data: {
              productId,
              artworkUploadId: before.current!.id,
              kind: "traced_original",
              storageKey: "test/invalid",
              mime: "image/png",
              bytes: 1,
            },
          }),
        );
        record = await prisma.artworkUpload.findUniqueOrThrow({
          where: { id: before.current!.id },
        });
        const key = artworkObjectKeys(record).preview;
        const bytes = await read(key);
        try {
          await storage.putPrivate(
            key,
            Buffer.from("tampered preview"),
            "image/webp",
          );
          await request(`${path}/${record.id}/preview`, 503);
        } finally {
          await storage.putPrivate(key, bytes, "image/webp");
        }
      },
    );
  },
);
