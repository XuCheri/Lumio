import "reflect-metadata";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { NestFactory } from "@nestjs/core";
import {
  ServiceUnavailableException,
  type INestApplication,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient } from "@prisma/client";
import {
  DeleteBucketPolicyCommand,
  GetBucketAclCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutBucketPolicyCommand,
} from "@aws-sdk/client-s3";
import sharp from "sharp";
import {
  HOME_AD_IMAGE_MAX_BYTES,
  HOME_AD_IMAGE_MAX_EDGE,
  HOME_AD_IMAGE_MAX_PIXELS,
  HomeAdImageView,
  PublicHomeAds,
  type CreateHomeAdInput,
  type HomeAdView,
  type UpdateHomeAdInput,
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
} from "../storage/object-storage";

function barrier() {
  let enter!: () => void, release!: () => void;
  const entered = new Promise<void>((resolve) => {
    enter = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { enter, release, entered, gate };
}

async function waitForBarrier(
  entered: Promise<void>,
  pending: Promise<unknown>,
) {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      entered,
      pending.then(() => {
        throw new Error("请求未进入预期的存储屏障");
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("等待存储屏障超时")), 10_000);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

test(
  "PostgreSQL + HTTP + MinIO: 首页广告图片上传、私有保存与公开读取",
  { skip: !postgresIntegrationEnabled(), timeout: 180_000 },
  async (t) => {
    const store = await createObjectStoreFixture();
    const priorEnvironment = Object.fromEntries(
      Object.keys(store.env).map((key) => [key, process.env[key]]),
    );
    Object.assign(process.env, store.env);
    const prisma = new PrismaClient();
    const client = objectClient(store.config);
    const adIds = new Set<string>();
    let app: INestApplication | undefined;
    let admins: Awaited<ReturnType<typeof createAdminFixture>> | undefined;
    let gacha: Awaited<ReturnType<typeof createGachaFixture>> | undefined;
    t.after(async () => {
      try {
        await app?.close();
        await prisma.homeAdvertisement.deleteMany({
          where: { id: { in: [...adIds] } },
        });
        await prisma.homeAdImage.deleteMany({
          where: { adId: { in: [...adIds] } },
        });
        await admins?.cleanup();
        await gacha?.cleanup();
      } finally {
        client.destroy();
        await prisma.$disconnect();
        await store.cleanup();
        for (const [key, value] of Object.entries(priorEnvironment)) {
          if (value === undefined) delete process.env[key];
          else process.env[key] = value;
        }
      }
    });
    admins = await createAdminFixture(prisma);
    gacha = await createGachaFixture(prisma);
    const { AppModule } = await import("../app.module");
    app = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    configureHttp(app);
    await app.listen(0, "127.0.0.1");
    const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api`;
    const origin = "http://127.0.0.1:3002";
    const storage = app.get(ObjectStorage);
    const appToken = app
      .get(JwtService)
      .sign({ sub: gacha.userId, typ: "access" });
    let owner = "",
      viewer = "";
    const reserve = () => {
      const id = randomUUID();
      adIds.add(id);
      return id;
    };
    const fetchApi = (path: string, init: RequestInit = {}) =>
      fetch(base + path, {
        ...init,
        headers: { cookie: owner, ...init.headers },
      });
    const request = async <T = HomeAdView>(
      path: string,
      status = 200,
      init: RequestInit = {},
    ) => {
      const response = await fetchApi(path, init);
      const body = (await response.json()) as T;
      assert.equal(response.status, status, `${path}: ${JSON.stringify(body)}`);
      return { response, body };
    };
    const json = (body: object, method = "POST"): RequestInit => ({
      method,
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const png = await sharp({
      create: { width: 160, height: 90, channels: 3, background: "#2277aa" },
    })
      .png()
      .toBuffer();
    const otherPng = await sharp({
      create: { width: 160, height: 90, channels: 3, background: "#ee9944" },
    })
      .png()
      .toBuffer();
    const form = (requestId: string, bytes = png, mime = "image/png") => {
      const body = new FormData();
      body.append("requestId", requestId);
      body.append(
        "file",
        new Blob([new Uint8Array(bytes)], { type: mime }),
        "广告原图.png",
      );
      return body;
    };
    const upload = (
      adId: string,
      requestId: string = randomUUID(),
      bytes = png,
      status = 201,
      headers: Record<string, string> = {},
      mime = "image/png",
    ) =>
      request<HomeAdImageView>(`/admin/home-ads/${adId}/images`, status, {
        method: "POST",
        headers: { origin, ...headers },
        body: form(requestId, bytes, mime),
      });
    const publicPath = (image: HomeAdImageView) =>
      image.imageUrl.replace(/^\/api/, "");
    const previewPath = (image: HomeAdImageView) =>
      image.previewUrl.replace(/^\/api/, "");
    const publicStatus = async (image: HomeAdImageView, expected: number) => {
      const response = await fetchApi(publicPath(image), {
        headers: { cookie: "" },
      });
      assert.equal(response.status, expected);
      await response.body?.cancel();
    };
    const seed = (
      image: HomeAdImageView,
      patch: Partial<CreateHomeAdInput> = {},
    ): CreateHomeAdInput => ({
      id: image.adId,
      title: `图片回归-${image.adId}`,
      subtitle: "活动说明",
      imageUrl: image.imageUrl,
      placement: "hero",
      sortOrder: 0,
      targetKind: "mall",
      targetId: null,
      startsAt: null,
      endsAt: null,
      ...patch,
    });
    const create = async (
      image: HomeAdImageView,
      patch: Partial<CreateHomeAdInput> = {},
    ) => (await request("/admin/home-ads", 201, json(seed(image, patch)))).body;
    const updateInput = (
      row: HomeAdView,
      patch: Partial<UpdateHomeAdInput> = {},
    ): UpdateHomeAdInput => ({
      title: row.title,
      subtitle: row.subtitle,
      imageUrl: row.imageUrl,
      placement: row.placement,
      sortOrder: row.sortOrder,
      targetKind: row.targetKind,
      targetId: row.targetId,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      status: row.status,
      revision: row.revision,
      ...patch,
    });
    const update = async (
      row: HomeAdView,
      patch: Partial<UpdateHomeAdInput>,
      status = 200,
    ) =>
      (
        await request(
          `/admin/home-ads/${row.id}`,
          status,
          json(updateInput(row, patch), "PUT"),
        )
      ).body;
    const readObject = async (key: string) =>
      Buffer.from(
        await (
          await client.send(
            new GetObjectCommand({ Bucket: store.config.bucket, Key: key }),
          )
        ).Body!.transformToByteArray(),
      );
    const objects = async (adId: string) =>
      (
        await client.send(
          new ListObjectsV2Command({
            Bucket: store.config.bucket,
            Prefix: `private/home-ads/${adId}/`,
          }),
        )
      ).Contents ?? [];
    const auditCount = (adId: string) =>
      prisma.adminAuditLog.count({
        where: { action: "home-ad.image-upload", targetId: adId },
      });
    const feed = async () =>
      PublicHomeAds.parse(
        (
          await request<PublicHomeAds>("/catalog/home-ads", 200, {
            headers: { cookie: "" },
          })
        ).body,
      );
    const fixtureAdId = reserve();
    let primary!: HomeAdImageView;
    let draft!: HomeAdView;

    await t.test(
      "上传必须有真实 owner 会话和后台 Origin，App JWT 或 body 角色不能越权",
      async () => {
        for (const role of ["owner", "viewer"] as const) {
          const { response } = await request("/admin/auth/login", 200, {
            ...json({
              username: admins![role].username,
              password: ADMIN_TEST_PASSWORD,
            }),
            headers: { origin, "content-type": "application/json", cookie: "" },
          });
          const cookie = response.headers.get("set-cookie")!.split(";")[0]!;
          if (role === "owner") owner = cookie;
          else viewer = cookie;
        }
        await upload(fixtureAdId, randomUUID(), png, 401, { cookie: "" });
        await upload(fixtureAdId, randomUUID(), png, 401, {
          cookie: "",
          authorization: `Bearer ${appToken}`,
        });
        await upload(fixtureAdId, randomUUID(), png, 403, { cookie: viewer });
        for (const invalidOrigin of ["", "https://untrusted.example"])
          await upload(fixtureAdId, randomUUID(), png, 403, {
            origin: invalidOrigin,
          });
        const spoofed = form(randomUUID());
        spoofed.append("role", "owner");
        spoofed.append("actorId", admins!.owner.id);
        await request(`/admin/home-ads/${fixtureAdId}/images`, 403, {
          method: "POST",
          headers: { origin, cookie: viewer },
          body: spoofed,
        });
        assert.equal(
          await prisma.homeAdImage.count({ where: { adId: fixtureAdId } }),
          0,
        );
        assert.equal((await objects(fixtureAdId)).length, 0);
      },
    );

    await t.test(
      "multipart 仅接受 file 与有效 requestId，不能注入存储键或跳过文件",
      async () => {
        const path = `/admin/home-ads/${fixtureAdId}/images`;
        const missingFile = new FormData();
        missingFile.append("requestId", randomUUID());
        const missingId = form(randomUUID());
        missingId.delete("requestId");
        const unexpected = form(randomUUID());
        unexpected.append("objectKey", "private/stolen.webp");
        const duplicate = form(randomUUID());
        duplicate.append("requestId", randomUUID());
        for (const body of [missingFile, missingId, unexpected, duplicate])
          await request(path, 400, {
            method: "POST",
            headers: { origin },
            body,
          });
        await upload(fixtureAdId, "not-a-uuid", png, 400);
        await upload("not-a-uuid", randomUUID(), png, 400);
        for (const suffix of ["%0A", "%0D%0A"])
          await upload(fixtureAdId + suffix, randomUUID(), png, 400);
        assert.equal(
          await prisma.homeAdImage.count({ where: { adId: fixtureAdId } }),
          0,
        );
      },
    );

    await t.test(
      "真实字节鉴别拒绝伪 PNG、损坏图、SVG 和空文件，不创建存储意图",
      async () => {
        for (const bytes of [
          Buffer.from("not an image"),
          png.subarray(0, 40),
          Buffer.from(
            '<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>',
          ),
          Buffer.alloc(0),
        ])
          await upload(fixtureAdId, randomUUID(), bytes, 400);
        assert.equal(
          await prisma.homeAdImage.count({ where: { adId: fixtureAdId } }),
          0,
        );
        assert.equal((await objects(fixtureAdId)).length, 0);
      },
    );

    await t.test(
      "8 MiB 上传上限、2400 万像素上限及真实多帧 WebP 均在保存前拒绝",
      async () => {
        await upload(
          fixtureAdId,
          randomUUID(),
          Buffer.alloc(HOME_AD_IMAGE_MAX_BYTES + 1),
          413,
        );
        const edge = Math.floor(Math.sqrt(HOME_AD_IMAGE_MAX_PIXELS)) + 1;
        const oversizedPixels = await sharp({
          create: {
            width: edge,
            height: edge,
            channels: 3,
            background: "#336699",
          },
        })
          .png()
          .toBuffer();
        assert.ok(oversizedPixels.length < HOME_AD_IMAGE_MAX_BYTES);
        await upload(fixtureAdId, randomUUID(), oversizedPixels, 400);
        const frames = Buffer.concat([
          Buffer.alloc(16 * 16 * 3, 0),
          Buffer.alloc(16 * 16 * 3, 255),
        ]);
        const animated = await sharp(frames, {
          raw: { width: 16, height: 32, channels: 3, pageHeight: 16 },
        })
          .webp({ loop: 0, delay: [100, 100] })
          .toBuffer();
        assert.equal(
          (await sharp(animated, { animated: true }).metadata()).pages,
          2,
        );
        await upload(
          fixtureAdId,
          randomUUID(),
          animated,
          400,
          {},
          "image/webp",
        );
        assert.equal(
          await prisma.homeAdImage.count({ where: { adId: fixtureAdId } }),
          0,
        );
      },
    );

    await t.test(
      "桶 ACL 私有但 policy 开放匿名读取时，先拒绝上传且不写入真实图片",
      async () => {
        const adId = reserve(),
          requestId = randomUUID();
        const controlKey = `test-controls/${randomUUID()}.txt`;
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
        try {
          const acl = await client.send(
            new GetBucketAclCommand({ Bucket: store.config.bucket }),
          );
          assert.ok(acl.Grants?.length);
          assert.ok(
            acl.Grants.every(
              (grant) => grant.Grantee?.Type === "CanonicalUser",
            ),
          );
          await storage.putPrivate(
            controlKey,
            Buffer.from("non-sensitive policy control"),
            "text/plain",
          );
          const control = await fetch(
            unsignedObjectUrl(store.config, controlKey),
          );
          assert.equal(
            control.status,
            200,
            "真实 MinIO policy 确实覆盖对象私有 ACL",
          );
          await control.body?.cancel();
          await upload(adId, requestId, png, 503);
          const failed = await prisma.homeAdImage.findUniqueOrThrow({
            where: { id: requestId },
          });
          assert.equal(failed.status, "failed");
          const remaining = await objects(adId);
          assert.equal(
            remaining.some((object) => object.Key === failed.objectKey),
            false,
          );
          assert.equal(
            remaining.length,
            0,
            "无敏感探针也应清理，不能留下真实图片",
          );
          assert.equal(await auditCount(adId), 0);
        } finally {
          await client.send(
            new DeleteBucketPolicyCommand({ Bucket: store.config.bucket }),
          );
          await storage.remove(controlKey);
        }
      },
    );

    await t.test(
      "广告创建前可上传，JPEG 自动转向压缩为私有 WebP 且剥离原图元数据",
      async () => {
        const source = await sharp({
          create: {
            width: 3200,
            height: 1200,
            channels: 3,
            background: "#4466aa",
          },
        })
          .withMetadata({ orientation: 6 })
          .withExifMerge({
            IFD0: {
              Artist: "private-artist-do-not-publish",
              Copyright: "private-source",
            },
          })
          .jpeg()
          .toBuffer();
        assert.equal((await sharp(source).metadata()).orientation, 6);
        assert.ok((await sharp(source).metadata()).exif);
        primary = HomeAdImageView.parse(
          (await upload(fixtureAdId, randomUUID(), source)).body,
        );
        assert.equal(
          await prisma.homeAdvertisement.count({ where: { id: fixtureAdId } }),
          0,
        );
        assert.equal(primary.status, "ready");
        assert.equal(primary.mime, "image/webp");
        assert.deepEqual(
          [primary.width, primary.height],
          [768, HOME_AD_IMAGE_MAX_EDGE],
        );
        const row = await prisma.homeAdImage.findUniqueOrThrow({
          where: { id: primary.id },
        });
        const stored = await readObject(row.objectKey);
        const meta = await sharp(stored).metadata();
        assert.equal(meta.format, "webp");
        assert.deepEqual(
          [meta.width, meta.height],
          [primary.width, primary.height],
        );
        assert.equal(meta.exif, undefined);
        assert.equal(meta.xmp, undefined);
        assert.equal(meta.icc, undefined);
        assert.equal(meta.orientation, undefined);
        assert.equal(stored.length, primary.bytes);
        assert.equal(
          createHash("sha256").update(stored).digest("hex"),
          row.sha256,
        );
        assert.equal(
          (await objects(fixtureAdId)).length,
          1,
          "仅保留规范化图片，不保留原图",
        );
        const unsigned = await fetch(
          unsignedObjectUrl(store.config, row.objectKey),
        );
        assert.equal(unsigned.status, 403);
        await unsigned.body?.cancel();
        assert.deepEqual(Object.keys(primary).sort(), [
          "adId",
          "bytes",
          "height",
          "id",
          "imageUrl",
          "mime",
          "previewUrl",
          "status",
          "width",
        ]);
        await publicStatus(primary, 404);
      },
    );

    await t.test(
      "静态 PNG、JPEG、WebP 按内容接受，错误 MIME 与文件名不会绕过或误拦规范化",
      async () => {
        for (const bytes of [
          png,
          await sharp(png).jpeg().toBuffer(),
          await sharp(png).webp().toBuffer(),
        ]) {
          const image = (
            await upload(
              reserve(),
              randomUUID(),
              bytes,
              201,
              {},
              "application/octet-stream",
            )
          ).body;
          assert.deepEqual([image.width, image.height], [160, 90]);
          assert.equal(image.mime, "image/webp");
          const row = await prisma.homeAdImage.findUniqueOrThrow({
            where: { id: image.id },
          });
          assert.equal(
            (await sharp(await readObject(row.objectKey)).metadata()).format,
            "webp",
          );
        }
      },
    );

    await t.test(
      "后台 owner 和 viewer 可读取草稿预览，匿名与 App 会话不能读取且草稿不公开",
      async () => {
        draft = await create(primary);
        const row = await prisma.homeAdImage.findUniqueOrThrow({
          where: { id: primary.id },
        });
        const stored = await readObject(row.objectKey);
        for (const cookie of [owner, viewer]) {
          const response = await fetchApi(previewPath(primary), {
            headers: { cookie },
          });
          assert.equal(response.status, 200);
          assert.equal(response.headers.get("content-type"), "image/webp");
          assert.equal(response.headers.get("cache-control"), "no-store");
          assert.equal(
            response.headers.get("x-content-type-options"),
            "nosniff",
          );
          assert.deepEqual(Buffer.from(await response.arrayBuffer()), stored);
        }
        await request(previewPath(primary), 401, { headers: { cookie: "" } });
        await request(previewPath(primary), 401, {
          headers: { cookie: "", authorization: `Bearer ${appToken}` },
        });
        for (const prefix of ["/admin", "/catalog"])
          for (const suffix of ["%0A", "%0D%0A"])
            for (const [adId, imageId] of [
              [primary.adId + suffix, primary.id],
              [primary.adId, primary.id + suffix],
            ])
              await request(
                `${prefix}/home-ads/${adId}/images/${imageId}`,
                404,
              );
        await publicStatus(primary, 404);
        assert.equal(
          (await feed()).items.some((row) => row.id === primary.adId),
          false,
        );
      },
    );

    await t.test(
      "同 ID 同内容重放保持对象和单次审计，异内容及跨广告复用 ID 均冲突",
      async () => {
        const adId = reserve(),
          requestId = randomUUID();
        const first = (await upload(adId, requestId)).body;
        const replay = (await upload(adId, requestId)).body;
        assert.deepEqual(replay, first);
        await upload(adId, requestId, otherPng, 409);
        await upload(reserve(), requestId, png, 409);
        assert.equal((await objects(adId)).length, 1);
        assert.equal(await prisma.homeAdImage.count({ where: { adId } }), 1);
        assert.equal(await auditCount(adId), 1);
      },
    );

    await t.test(
      "存储写入故障留下 failed 意图，同文件可恢复且不会接受换文件重试",
      async () => {
        const adId = reserve(),
          requestId = randomUUID();
        const originalPut = storage.putPrivate.bind(storage);
        storage.putPrivate = async (key, bytes, mime) => {
          if (key.includes(requestId) && mime === "image/webp")
            throw new ServiceUnavailableException("synthetic storage outage");
          await originalPut(key, bytes, mime);
        };
        try {
          await upload(adId, requestId, png, 503);
        } finally {
          storage.putPrivate = originalPut;
        }
        const failed = await prisma.homeAdImage.findUniqueOrThrow({
          where: { id: requestId },
        });
        assert.equal(failed.status, "failed");
        assert.equal(failed.leaseToken, null);
        assert.equal(await auditCount(adId), 0);
        await request(
          "/admin/home-ads",
          400,
          json(
            seed(primary, {
              id: adId,
              imageUrl: `/api/catalog/home-ads/${adId}/images/${requestId}`,
            }),
          ),
        );
        assert.equal(
          await prisma.homeAdvertisement.count({ where: { id: adId } }),
          0,
        );
        await upload(adId, requestId, otherPng, 409);
        const recovered = (await upload(adId, requestId)).body;
        assert.equal(recovered.id, requestId);
        assert.equal(
          (
            await prisma.homeAdImage.findUniqueOrThrow({
              where: { id: requestId },
            })
          ).status,
          "ready",
        );
        assert.equal(await auditCount(adId), 1);
      },
    );

    await t.test(
      "同 ID 并发只有一个上传完成，处理中冲突、完成后重放且只记一次审计",
      async () => {
        const adId = reserve(),
          requestId = randomUUID();
        const originalPut = storage.putPrivate.bind(storage);
        const blocked = barrier();
        storage.putPrivate = async (key, bytes, mime) => {
          if (key.includes(requestId) && mime === "image/webp") {
            blocked.enter();
            await blocked.gate;
          }
          await originalPut(key, bytes, mime);
        };
        const pending = upload(adId, requestId);
        try {
          await waitForBarrier(blocked.entered, pending);
          await upload(adId, requestId, png, 409);
          assert.equal(await auditCount(adId), 0);
        } finally {
          blocked.release();
          try {
            await pending;
          } finally {
            storage.putPrivate = originalPut;
          }
        }
        await upload(adId, requestId);
        assert.equal(await auditCount(adId), 1);
        assert.equal((await objects(adId)).length, 1);
      },
    );

    await t.test(
      "过期租约同 ID 接管后，旧请求迟到失败不能撤销新成品或重复记审计",
      async () => {
        const adId = reserve(),
          requestId = randomUUID();
        const originalPut = storage.putPrivate.bind(storage);
        const blocked = barrier();
        let first = true;
        storage.putPrivate = async (key, bytes, mime) => {
          if (first && key.includes(requestId) && mime === "image/webp") {
            first = false;
            blocked.enter();
            await blocked.gate;
            throw new ServiceUnavailableException(
              "late failure from superseded upload",
            );
          }
          await originalPut(key, bytes, mime);
        };
        const pending = upload(adId, requestId, png, 503);
        let replacement!: HomeAdImageView;
        try {
          await waitForBarrier(blocked.entered, pending);
          const oldLease = await prisma.homeAdImage.findUniqueOrThrow({
            where: { id: requestId },
          });
          assert.equal(oldLease.status, "pending");
          await prisma.homeAdImage.update({
            where: { id: requestId },
            data: { leaseUntil: new Date(Date.now() - 1000) },
          });
          replacement = (await upload(adId, requestId)).body;
          assert.equal(replacement.status, "ready");
        } finally {
          blocked.release();
          try {
            await pending;
          } finally {
            storage.putPrivate = originalPut;
          }
        }
        const ready = await prisma.homeAdImage.findUniqueOrThrow({
          where: { id: requestId },
        });
        assert.equal(ready.status, "ready");
        assert.equal(ready.leaseToken, null);
        const stored = await readObject(ready.objectKey);
        assert.equal(
          createHash("sha256").update(stored).digest("hex"),
          ready.sha256,
        );
        assert.equal(stored.length, replacement.bytes);
        assert.equal((await objects(adId)).length, 1);
        assert.equal(await auditCount(adId), 1);
        assert.deepEqual((await upload(adId, requestId)).body, replacement);
        assert.equal(await auditCount(adId), 1);
      },
    );

    await t.test(
      "上传 I/O 中 owner 降权会阻止完成和审计，恢复权限后同文件可以重试",
      async () => {
        const adId = reserve(),
          requestId = randomUUID();
        const originalPut = storage.putPrivate.bind(storage);
        const blocked = barrier();
        storage.putPrivate = async (key, bytes, mime) => {
          if (key.includes(requestId) && mime === "image/webp") {
            blocked.enter();
            await blocked.gate;
          }
          await originalPut(key, bytes, mime);
        };
        const pending = upload(adId, requestId, png, 403);
        try {
          await waitForBarrier(blocked.entered, pending);
          await prisma.adminAccount.update({
            where: { id: admins!.owner.id },
            data: { role: "viewer" },
          });
        } finally {
          blocked.release();
          try {
            await pending;
          } finally {
            storage.putPrivate = originalPut;
            await prisma.adminAccount.update({
              where: { id: admins!.owner.id },
              data: { role: "owner" },
            });
          }
        }
        assert.equal(
          (
            await prisma.homeAdImage.findUniqueOrThrow({
              where: { id: requestId },
            })
          ).status,
          "failed",
        );
        assert.equal(await auditCount(adId), 0);
        const recovered = (await upload(adId, requestId)).body;
        assert.equal(recovered.status, "ready");
        assert.equal(await auditCount(adId), 1);
      },
    );

    await t.test(
      "创建和编辑只绑定同广告的 ready 图片，伪路径、缺失图片和跨广告引用失败",
      async () => {
        const anotherAd = reserve();
        await request(
          "/admin/home-ads",
          400,
          json(seed(primary, { id: anotherAd })),
        );
        const missingAd = reserve();
        await request(
          "/admin/home-ads",
          400,
          json(
            seed(primary, {
              id: missingAd,
              imageUrl: `/api/catalog/home-ads/${missingAd}/images/${randomUUID()}`,
            }),
          ),
        );
        await update(draft, { imageUrl: primary.previewUrl }, 400);
        const elsewhere = (await upload(reserve())).body;
        await update(draft, { imageUrl: elsewhere.imageUrl }, 400);
        const unchanged = (await request(`/admin/home-ads/${draft.id}`)).body;
        assert.equal(unchanged.imageUrl, primary.imageUrl);
        assert.equal(unchanged.revision, draft.revision);
      },
    );

    await t.test(
      "历史大写 UUID 广告可上传发布，大小写不同的两个广告保持独立身份和图片绑定",
      async () => {
        const lowerId = "a" + randomUUID().slice(1);
        const upperId = lowerId.toUpperCase();
        adIds.add(lowerId);
        adIds.add(upperId);
        // These rows model pre-existing TEXT identifiers, before the image-upload feature.
        await prisma.homeAdvertisement.createMany({
          data: [lowerId, upperId].map((id) => ({
            id,
            title: `历史广告-${id}`,
            imageUrl: "https://images.example.com/legacy-banner.jpg",
            placement: "hero" as const,
            targetKind: "mall" as const,
          })),
        });
        const upperImage = (await upload(upperId)).body;
        const lowerImage = (await upload(lowerId, randomUUID(), otherPng)).body;
        assert.equal(upperImage.adId, upperId);
        assert.equal(lowerImage.adId, lowerId);
        assert.equal(
          upperImage.imageUrl,
          `/api/catalog/home-ads/${upperId}/images/${upperImage.id}`,
        );
        assert.equal(
          lowerImage.imageUrl,
          `/api/catalog/home-ads/${lowerId}/images/${lowerImage.id}`,
        );
        let upper = (await request(`/admin/home-ads/${upperId}`)).body;
        let lower = (await request(`/admin/home-ads/${lowerId}`)).body;
        await update(upper, { imageUrl: lowerImage.imageUrl }, 400);
        await update(lower, { imageUrl: upperImage.imageUrl }, 400);
        upper = await update(upper, {
          imageUrl: upperImage.imageUrl,
          status: "live",
        });
        lower = await update(lower, {
          imageUrl: lowerImage.imageUrl,
          status: "live",
        });
        assert.equal(upper.id, upperId);
        assert.equal(lower.id, lowerId);
        const images: Buffer[] = [];
        for (const image of [upperImage, lowerImage]) {
          const response = await fetchApi(publicPath(image), {
            headers: { cookie: "" },
          });
          assert.equal(response.status, 200);
          const bytes = Buffer.from(await response.arrayBuffer());
          assert.equal((await sharp(bytes).metadata()).format, "webp");
          images.push(bytes);
        }
        assert.notDeepEqual(
          images[0],
          images[1],
          "两个广告不能读取同一个被归一化的身份",
        );
        for (const prefix of ["/admin", "/catalog"]) {
          await request(
            `${prefix}/home-ads/${lowerId}/images/${upperImage.id}`,
            404,
          );
          await request(
            `${prefix}/home-ads/${upperId}/images/${lowerImage.id}`,
            404,
          );
        }
        assert.equal(
          await prisma.homeAdvertisement.count({
            where: { id: { in: [lowerId, upperId] } },
          }),
          2,
        );
      },
    );

    await t.test(
      "正式发布后匿名取得实际可解码 WebP，公开 JSON 不泄露私有键、源地址或预览入口",
      async () => {
        draft = await update(draft, { status: "live" });
        const response = await fetchApi(publicPath(primary), {
          headers: { cookie: "" },
        });
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("content-type"), "image/webp");
        assert.equal(response.headers.get("x-content-type-options"), "nosniff");
        assert.equal(response.headers.get("cache-control"), "no-store");
        const bytes = Buffer.from(await response.arrayBuffer());
        assert.equal((await sharp(bytes).metadata()).format, "webp");
        assert.equal(bytes.length, primary.bytes);
        const publicFeed = (
          await request<PublicHomeAds>("/catalog/home-ads", 200, {
            headers: { cookie: "" },
          })
        ).body;
        PublicHomeAds.parse(publicFeed);
        const item = publicFeed.items.find((row) => row.id === primary.adId)!;
        assert.ok(item);
        assert.equal(item.imageUrl, primary.imageUrl);
        const serialized = JSON.stringify(item);
        const privateRow = await prisma.homeAdImage.findUniqueOrThrow({
          where: { id: primary.id },
        });
        for (const forbidden of [
          privateRow.objectKey,
          store.config.endpoint,
          store.config.bucket,
          store.config.secretKey,
          "previewUrl",
          "requestHash",
          "objectKey",
          "actorId",
          "private-artist-do-not-publish",
        ])
          assert.equal(
            serialized.includes(forbidden),
            false,
            `${forbidden} must remain private`,
          );
        assert.equal(response.headers.get("location"), null);
      },
    );

    await t.test(
      "未到排期、过期、归档及被替换的旧图均为 404，当前新图才能公开",
      async () => {
        draft = await update(draft, {
          startsAt: new Date(Date.now() + 60_000).toISOString(),
        });
        await publicStatus(primary, 404);
        assert.equal(
          (await feed()).items.some((row) => row.id === draft.id),
          false,
        );
        draft = await update(draft, {
          startsAt: null,
          endsAt: new Date(Date.now() + 60_000).toISOString(),
        });
        await publicStatus(primary, 200);
        // Advance persisted schedule to the past instead of making the suite sleep for expiry.
        await prisma.homeAdvertisement.update({
          where: { id: draft.id },
          data: { endsAt: new Date(Date.now() - 1000) },
        });
        await publicStatus(primary, 404);
        draft = (await request(`/admin/home-ads/${draft.id}`)).body;
        draft = await update(draft, { status: "archived" });
        await publicStatus(primary, 404);
        draft = await update(draft, { status: "live", endsAt: null });
        const replacement = (await upload(draft.id, randomUUID(), otherPng))
          .body;
        draft = await update(draft, { imageUrl: replacement.imageUrl });
        await publicStatus(primary, 404);
        await publicStatus(replacement, 200);
        primary = replacement;
      },
    );

    await t.test(
      "关联卡池不可见时广告图片同步拒绝；存储对象丢失时无法完成发布",
      async () => {
        const targeted = (await upload(reserve())).body;
        let row = await create(targeted, {
          targetKind: "pool",
          targetId: gacha!.poolId,
        });
        row = await update(row, { status: "live" });
        await publicStatus(targeted, 200);
        await prisma.pool.update({
          where: { id: gacha!.poolId },
          data: { status: "draft" },
        });
        try {
          await publicStatus(targeted, 404);
          assert.equal(
            (await feed()).items.some((item) => item.id === row.id),
            false,
          );
        } finally {
          await prisma.pool.update({
            where: { id: gacha!.poolId },
            data: { status: "live" },
          });
        }
        const absent = (await upload(reserve())).body;
        const unpublished = await create(absent);
        const stored = await prisma.homeAdImage.findUniqueOrThrow({
          where: { id: absent.id },
        });
        const data = await readObject(stored.objectKey);
        await storage.remove(stored.objectKey);
        try {
          await update(unpublished, { status: "live" }, 503);
          const unchanged = (await request(`/admin/home-ads/${unpublished.id}`))
            .body;
          assert.equal(unchanged.status, "draft");
          assert.equal(unchanged.revision, unpublished.revision);
        } finally {
          await storage.putPrivate(stored.objectKey, data, "image/webp");
        }
        await update(unpublished, { status: "live" });
        await publicStatus(absent, 200);
      },
    );

    await t.test(
      "存储读取期间下架会再次校验可见性，不返回已经读出的图片字节",
      async () => {
        const stored = await prisma.homeAdImage.findUniqueOrThrow({
          where: { id: primary.id },
        });
        const originalRead = storage.readPrivate.bind(storage);
        const blocked = barrier();
        storage.readPrivate = async (key, bytes, sha256, maxBytes) => {
          const data = await originalRead(key, bytes, sha256, maxBytes);
          if (key === stored.objectKey) {
            blocked.enter();
            await blocked.gate;
          }
          return data;
        };
        const pending = fetchApi(publicPath(primary), {
          headers: { cookie: "" },
        });
        try {
          await waitForBarrier(blocked.entered, pending);
          draft = await update(draft, { status: "archived" });
        } finally {
          blocked.release();
          try {
            const response = await pending;
            assert.equal(response.status, 404);
            assert.notEqual(response.headers.get("content-type"), "image/webp");
            await response.body?.cancel();
          } finally {
            storage.readPrivate = originalRead;
          }
        }
      },
    );
  },
);
