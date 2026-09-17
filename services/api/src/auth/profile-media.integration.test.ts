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
import { AuthUser, ProfileAvatarView } from "@lumio/shared";
import { configureHttp } from "../http";
import { createProfileFixture } from "../testing/profile-fixture";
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
  "PostgreSQL + HTTP + MinIO: 账号头像私有暂存、资料发布与注销并发",
  { skip: !postgresIntegrationEnabled(), timeout: 180_000 },
  async (t) => {
    const store = await createObjectStoreFixture();
    const priorEnvironment = Object.fromEntries(
      Object.keys(store.env).map((key) => [key, process.env[key]]),
    );
    Object.assign(process.env, store.env);
    const prisma = new PrismaClient();
    const client = objectClient(store.config);
    const accounts: Awaited<ReturnType<typeof createProfileFixture>>[] = [];
    let app: INestApplication | undefined;
    t.after(async () => {
      try {
        await app?.close();
        for (const account of accounts) await account.cleanup();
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
    for (const name of ["头像甲", "头像乙", "上传时注销", "修改时注销"]) {
      accounts.push(await createProfileFixture(name));
    }
    const [a, b, uploading, editing] = accounts;
    assert.ok(a && b && uploading && editing);
    const { AppModule } = await import("../app.module");
    app = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    configureHttp(app);
    await app.listen(0, "127.0.0.1");
    const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api`;
    const storage = app.get(ObjectStorage);
    const jwt = app.get(JwtService);
    const tokens = accounts.map((account) =>
      jwt.sign({ sub: account.user.id, typ: "access" }),
    );
    const [tokenA, tokenB, uploadToken, editToken] = tokens;
    assert.ok(tokenA && tokenB && uploadToken && editToken);
    const fetchApi = (path: string, init: RequestInit = {}, token = tokenA) =>
      fetch(base + path, {
        ...init,
        headers: {
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...init.headers,
        },
      });
    const request = async <T = AuthUser>(
      path: string,
      status = 200,
      init: RequestInit = {},
      token = tokenA,
    ) => {
      const response = await fetchApi(path, init, token);
      const body = (await response.json()) as T;
      assert.equal(response.status, status, `${path}: ${JSON.stringify(body)}`);
      return body;
    };
    const patch = (input: object, status = 200, token = tokenA) =>
      request(
        "/auth/me",
        status,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(input),
        },
        token,
      );
    const removeAccount = (token: string) =>
      request("/auth/account", 200, { method: "DELETE" }, token);
    const readObject = async (key: string) =>
      Buffer.from(
        await (
          await client.send(
            new GetObjectCommand({ Bucket: store.config.bucket, Key: key }),
          )
        ).Body!.transformToByteArray(),
      );
    const objects = async (userId: string, requestId = "") =>
      (
        await client.send(
          new ListObjectsV2Command({
            Bucket: store.config.bucket,
            Prefix: `private/profile-avatars/${userId}/${requestId}`,
          }),
        )
      ).Contents ?? [];
    const publicPath = (image: ProfileAvatarView) =>
      image.avatarUrl.replace(/^\/api/, "");
    const previewPath = (image: ProfileAvatarView) =>
      image.previewUrl.replace(/^\/api/, "");
    const publicStatus = async (image: ProfileAvatarView, status: number) => {
      const response = await fetchApi(publicPath(image), {}, "");
      assert.equal(response.status, status);
      await response.body?.cancel();
    };
    const privateMarker = "PROFILE_PRIVATE_EXIF_NOT_FOR_PUBLIC_RESPONSE";
    // The central square is green; the red and blue side strips must be cropped away.
    const raw = Buffer.alloc(1200 * 600 * 3);
    for (let y = 0; y < 600; y++) {
      for (let x = 0; x < 1200; x++) {
        raw[(y * 1200 + x) * 3 + (x < 300 ? 0 : x < 900 ? 1 : 2)] = 255;
      }
    }
    const png = await sharp(raw, {
      raw: { width: 1200, height: 600, channels: 3 },
    })
      .withMetadata({ orientation: 1 })
      .withExifMerge({ IFD0: { Artist: privateMarker } })
      .png()
      .toBuffer();
    const otherPng = await sharp({
      create: { width: 800, height: 600, channels: 3, background: "#ee9944" },
    })
      .png()
      .toBuffer();
    const form = (requestId: string, bytes = png, mime = "image/png") => {
      const body = new FormData();
      body.append("requestId", requestId);
      body.append(
        "file",
        new Blob([new Uint8Array(bytes)], { type: mime }),
        "头像原图.png",
      );
      return body;
    };
    const upload = (
      requestId: string = randomUUID(),
      bytes = png,
      status = 201,
      token = tokenA,
      mime = "image/png",
    ) =>
      request<ProfileAvatarView>(
        "/auth/me/avatars",
        status,
        { method: "POST", body: form(requestId, bytes, mime) },
        token,
      );
    let primary!: ProfileAvatarView;

    await t.test(
      "旧资料默认 bio 为 null，旧绝对头像与简介在仅修改昵称时保持",
      async () => {
        const initial = await request("/auth/me");
        assert.equal(initial.bio, null);
        AuthUser.parse(initial);
        const oldUrl = "https://images.example.com/legacy-avatar.jpg";
        await prisma.user.update({
          where: { id: a.user.id },
          data: { avatarUrl: oldUrl, bio: "旧简介" },
        });
        const updated = AuthUser.parse(await patch({ nickname: "  新昵称  " }));
        assert.equal(updated.nickname, "新昵称");
        assert.equal(updated.bio, "旧简介");
        assert.equal(updated.avatarUrl, oldUrl);
      },
    );

    await t.test(
      "资料校验返回 400 且保留会话，不能直接指定头像 URL、账号或角色",
      async () => {
        const before = await a.readUser();
        for (const input of [
          { nickname: "合法昵称", bio: "长".repeat(61) },
          { nickname: "合法昵称", bio: 123 },
          { nickname: "合法昵称", avatarId: "not-a-uuid" },
          {
            nickname: "合法昵称",
            avatarUrl: "https://evil.example/avatar.png",
          },
          { nickname: "合法昵称", userId: b.user.id },
          { nickname: "合法昵称", role: "admin" },
          { nickname: "合法昵称", isCreator: true },
          { nickname: " " },
          { bio: "不能省略昵称" },
        ]) {
          await patch(input, 400);
          assert.equal((await request("/auth/me")).id, a.user.id);
        }
        assert.deepEqual(await a.readUser(), before);
        const expired = jwt.sign(
          { sub: a.user.id, typ: "access" },
          { expiresIn: -1 },
        );
        await patch({ nickname: "未登录" }, 401, "");
        await upload(randomUUID(), png, 401, "");
        await upload(randomUUID(), png, 401, expired);
      },
    );

    await t.test(
      "上传只接收 file 和 requestId；伪格式、超容量、超像素及动画都不入库",
      async () => {
        const before = await prisma.profileAvatar.count({
          where: { userId: a.user.id },
        });
        for (const extra of ["userId", "role"]) {
          const body = form(randomUUID());
          body.append(extra, b.user.id);
          await request("/auth/me/avatars", 400, { method: "POST", body });
        }
        const missing = new FormData();
        missing.append("requestId", randomUUID());
        await request("/auth/me/avatars", 400, {
          method: "POST",
          body: missing,
        });
        await upload("not-a-uuid", png, 400);
        for (const bytes of [
          Buffer.alloc(0),
          Buffer.from("not an image"),
          Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
        ]) {
          await upload(randomUUID(), bytes, 400);
        }
        await upload(randomUUID(), Buffer.alloc(8 * 1024 * 1024 + 1), 413);
        const oversized = await sharp({
          create: {
            width: 5000,
            height: 5000,
            channels: 3,
            background: "#336699",
          },
        })
          .png()
          .toBuffer();
        await upload(randomUUID(), oversized, 400);
        const animated = await sharp(
          Buffer.concat([
            Buffer.alloc(16 * 16 * 3, 0),
            Buffer.alloc(16 * 16 * 3, 255),
          ]),
          {
            raw: { width: 16, height: 32, channels: 3, pageHeight: 16 },
          },
        )
          .webp({ loop: 0, delay: [100, 100] })
          .toBuffer();
        assert.equal(
          (await sharp(animated, { animated: true }).metadata()).pages,
          2,
        );
        await upload(randomUUID(), animated, 400, tokenA, "image/webp");
        assert.equal(
          await prisma.profileAvatar.count({ where: { userId: a.user.id } }),
          before,
        );
        assert.equal((await objects(a.user.id)).length, 0);
      },
    );

    await t.test(
      "真实桶 policy 允许匿名读取时，私有 ACL 不能绕过上传前探测",
      async () => {
        const id = randomUUID();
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
          const anonymous = await fetch(
            unsignedObjectUrl(store.config, controlKey),
          );
          assert.equal(anonymous.status, 200);
          await anonymous.body?.cancel();
          await upload(id, png, 503);
          const failed = await prisma.profileAvatar.findUniqueOrThrow({
            where: { id },
          });
          assert.equal(failed.status, "failed");
          assert.equal(
            (await objects(a.user.id, id)).length,
            0,
            "真实头像未写入且探针已经清理",
          );
        } finally {
          await client.send(
            new DeleteBucketPolicyCommand({ Bucket: store.config.bucket }),
          );
          await storage.remove(controlKey);
        }
      },
    );

    await t.test(
      "真实 PNG 裁成 512 方形 WebP、剥离元数据，只存成品且暂存不发布",
      async () => {
        const before = await a.readUser();
        primary = ProfileAvatarView.parse(await upload());
        assert.equal(primary.width, 512);
        assert.equal(primary.height, 512);
        assert.equal(primary.mime, "image/webp");
        assert.equal(primary.avatarUrl, `/api/profile/avatars/${primary.id}`);
        assert.equal(primary.previewUrl, `/api/auth/me/avatars/${primary.id}`);
        assert.deepEqual(
          Object.keys(primary).sort(),
          [
            "avatarUrl",
            "bytes",
            "height",
            "id",
            "mime",
            "previewUrl",
            "status",
            "width",
          ].sort(),
        );
        const row = await prisma.profileAvatar.findUniqueOrThrow({
          where: { id: primary.id },
        });
        assert.equal(row.userId, a.user.id);
        const bytes = await readObject(row.objectKey);
        const metadata = await sharp(bytes).metadata();
        assert.equal(metadata.format, "webp");
        assert.deepEqual([metadata.width, metadata.height], [512, 512]);
        assert.equal(metadata.exif, undefined);
        assert.equal(metadata.icc, undefined);
        assert.equal(metadata.xmp, undefined);
        assert.equal(metadata.orientation, undefined);
        assert.equal(bytes.length, primary.bytes);
        assert.equal(
          createHash("sha256").update(bytes).digest("hex"),
          row.sha256,
        );
        const { data, info } = await sharp(bytes)
          .removeAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });
        for (const [x, y] of [
          [8, 8],
          [256, 256],
          [503, 503],
        ] as const) {
          const offset = (y * info.width + x) * info.channels;
          assert.ok(
            data[offset]! < 15 &&
              data[offset + 1]! > 240 &&
              data[offset + 2]! < 15,
            "两侧色条应裁掉，输出中心绿色方形",
          );
        }
        assert.equal((await objects(a.user.id, primary.id)).length, 1);
        const anonymous = await fetch(
          unsignedObjectUrl(store.config, row.objectKey),
        );
        assert.equal(anonymous.status, 403);
        await anonymous.body?.cancel();
        assert.equal((await a.readUser()).avatarUrl, before.avatarUrl);
        await publicStatus(primary, 404);
      },
    );

    await t.test(
      "暂存头像仅本人预览；跨账号与畸形 ID 统一隐藏，匿名不能预览",
      async () => {
        const preview = await fetchApi(previewPath(primary));
        assert.equal(preview.status, 200);
        assert.match(preview.headers.get("cache-control") ?? "", /no-store/);
        assert.equal(preview.headers.get("x-content-type-options"), "nosniff");
        assert.equal(
          (await sharp(Buffer.from(await preview.arrayBuffer())).metadata())
            .format,
          "webp",
        );
        await request(previewPath(primary), 404, {}, tokenB);
        await request(previewPath(primary), 401, {}, "");
        for (const suffix of ["%0A", "%0D%0A"]) {
          await request(previewPath(primary) + suffix, 404);
          await request(publicPath(primary) + suffix, 404, {}, "");
        }
        await publicStatus(primary, 404);
      },
    );

    await t.test(
      "同账号同 ID 同内容重放不重复存储，换内容或换账号冲突",
      async () => {
        const before = await prisma.profileAvatar.findUniqueOrThrow({
          where: { id: primary.id },
        });
        assert.deepEqual(await upload(primary.id), primary);
        await upload(primary.id, otherPng, 409);
        await upload(primary.id, png, 409, tokenB);
        assert.deepEqual(
          await prisma.profileAvatar.findUniqueOrThrow({
            where: { id: primary.id },
          }),
          before,
        );
        assert.equal((await objects(a.user.id, primary.id)).length, 1);
      },
    );

    await t.test(
      "写入失败记录 failed 且不可绑定；恢复后仅同账号同内容可以重试",
      async () => {
        const id = randomUUID();
        const original = storage.putPrivate.bind(storage);
        storage.putPrivate = async (key, bytes, mime) => {
          if (key.includes(id) && mime === "image/webp")
            throw new ServiceUnavailableException("injected image failure");
          await original(key, bytes, mime);
        };
        try {
          await upload(id, png, 503);
        } finally {
          storage.putPrivate = original;
        }
        assert.equal(
          (await prisma.profileAvatar.findUniqueOrThrow({ where: { id } }))
            .status,
          "failed",
        );
        await patch({ nickname: "不能绑定失败头像", avatarId: id }, 400);
        await upload(id, otherPng, 409);
        const recovered = await upload(id);
        assert.equal(recovered.status, "ready");
        assert.equal((await objects(a.user.id, id)).length, 1);
      },
    );

    await t.test(
      "同 ID 并发上传在处理中返回冲突，完成后只保留一个 ready 成品",
      async () => {
        const id = randomUUID();
        const original = storage.putPrivate.bind(storage);
        const blocked = barrier();
        storage.putPrivate = async (key, bytes, mime) => {
          if (key.includes(id) && mime === "image/webp") {
            blocked.enter();
            await blocked.gate;
          }
          await original(key, bytes, mime);
        };
        const pending = upload(id);
        try {
          await waitForBarrier(blocked.entered, pending);
          await upload(id, png, 409);
          await patch({ nickname: "不能绑定处理中头像", avatarId: id }, 400);
        } finally {
          blocked.release();
          try {
            await pending;
          } finally {
            storage.putPrivate = original;
          }
        }
        assert.equal((await upload(id)).status, "ready");
        assert.equal(await prisma.profileAvatar.count({ where: { id } }), 1);
        assert.equal((await objects(a.user.id, id)).length, 1);
      },
    );

    await t.test(
      "过期租约接管后，旧上传迟到失败不能撤销新 ready 状态或对象",
      async () => {
        const id = randomUUID();
        const original = storage.putPrivate.bind(storage);
        const blocked = barrier();
        let first = true;
        storage.putPrivate = async (key, bytes, mime) => {
          if (first && key.includes(id) && mime === "image/webp") {
            first = false;
            blocked.enter();
            await blocked.gate;
            throw new ServiceUnavailableException(
              "late failure from old lease",
            );
          }
          await original(key, bytes, mime);
        };
        const pending = upload(id, png, 503);
        let replacement!: ProfileAvatarView;
        try {
          await waitForBarrier(blocked.entered, pending);
          await prisma.profileAvatar.update({
            where: { id },
            data: { leaseUntil: new Date(Date.now() - 1000) },
          });
          replacement = await upload(id);
        } finally {
          blocked.release();
          try {
            await pending;
          } finally {
            storage.putPrivate = original;
          }
        }
        const row = await prisma.profileAvatar.findUniqueOrThrow({
          where: { id },
        });
        assert.equal(row.status, "ready");
        assert.equal(row.leaseToken, null);
        const bytes = await readObject(row.objectKey);
        assert.equal(
          createHash("sha256").update(bytes).digest("hex"),
          row.sha256,
        );
        assert.equal(bytes.length, replacement.bytes);
        assert.deepEqual(await upload(id), replacement);
        assert.equal((await objects(a.user.id, id)).length, 1);
      },
    );

    await t.test(
      "发布只绑定本人 ready 头像，返回资料不暴露对象键、源地址或预览 URL",
      async () => {
        const before = await b.readUser();
        await patch(
          { nickname: "跨账户不能绑定", avatarId: primary.id },
          400,
          tokenB,
        );
        assert.deepEqual(await b.readUser(), before);
        await patch({ nickname: "不存在的头像", avatarId: randomUUID() }, 400);
        const response = await patch({
          nickname: "头像发布",
          bio: "  这是简介  ",
          avatarId: primary.id,
        });
        assert.equal(response.avatarUrl, primary.avatarUrl);
        assert.equal(response.bio, "这是简介");
        const row = await prisma.profileAvatar.findUniqueOrThrow({
          where: { id: primary.id },
        });
        const serialized = JSON.stringify(response);
        for (const secret of [
          row.objectKey,
          store.config.endpoint,
          store.config.secretKey,
          primary.previewUrl,
          privateMarker,
        ]) {
          assert.equal(serialized.includes(secret), false);
        }
        assert.equal(
          /objectKey|requestHash|leaseToken|previewUrl|passwordHash/.test(
            serialized,
          ),
          false,
        );
        const published = await fetchApi(publicPath(primary), {}, "");
        assert.equal(published.status, 200);
        assert.equal(published.headers.get("content-type"), "image/webp");
        assert.match(published.headers.get("cache-control") ?? "", /no-store/);
        assert.equal(
          published.headers.get("x-content-type-options"),
          "nosniff",
        );
        assert.equal(published.headers.get("location"), null);
        assert.equal(
          (await sharp(Buffer.from(await published.arrayBuffer())).metadata())
            .format,
          "webp",
        );
      },
    );

    await t.test(
      "仅昵称更新保留新头像和简介；简介空白、头像 null 分别显式清除",
      async () => {
        const nicknameOnly = await patch({ nickname: "仅换昵称" });
        assert.equal(nicknameOnly.avatarUrl, primary.avatarUrl);
        assert.equal(nicknameOnly.bio, "这是简介");
        const clearedBio = await patch({ nickname: "清简介", bio: "  \n  " });
        assert.equal(clearedBio.bio, null);
        assert.equal(clearedBio.avatarUrl, primary.avatarUrl);
        const clearedAvatar = await patch({
          nickname: "清头像",
          avatarId: null,
        });
        assert.equal(clearedAvatar.avatarUrl, null);
        await publicStatus(primary, 404);
        await patch({ nickname: "重新发布", avatarId: primary.id });
        await publicStatus(primary, 200);
      },
    );

    await t.test(
      "替换后旧头像立即公开 404，暂存预览仍归本人；清除后新头像也隐藏",
      async () => {
        const replacement = await upload(randomUUID(), otherPng);
        await patch({ nickname: "已替换", avatarId: replacement.id });
        await publicStatus(primary, 404);
        await publicStatus(replacement, 200);
        const preview = await fetchApi(previewPath(primary));
        assert.equal(preview.status, 200);
        await preview.body?.cancel();
        await patch({ nickname: "清除替换头像", avatarId: null });
        await publicStatus(replacement, 404);
      },
    );

    await t.test(
      "成品丢失不能发布，头像及其他资料整笔保持；恢复对象后可以重试",
      async () => {
        const image = await upload();
        const row = await prisma.profileAvatar.findUniqueOrThrow({
          where: { id: image.id },
        });
        const bytes = await readObject(row.objectKey);
        const before = await a.readUser();
        await storage.remove(row.objectKey);
        try {
          await patch(
            { nickname: "不能局部保存", bio: "也不能写入", avatarId: image.id },
            503,
          );
          assert.deepEqual(await a.readUser(), before);
        } finally {
          await storage.putPrivate(row.objectKey, bytes, "image/webp");
        }
        await patch({ nickname: "恢复后发布", avatarId: image.id });
        await publicStatus(image, 200);
      },
    );

    await t.test(
      "公开读取期间清除当前头像，存储读取完成后再次复核而不返回旧字节",
      async () => {
        await patch({ nickname: "读取竞态", avatarId: primary.id });
        const row = await prisma.profileAvatar.findUniqueOrThrow({
          where: { id: primary.id },
        });
        const original = storage.readPrivate.bind(storage);
        const blocked = barrier();
        storage.readPrivate = async (key, bytes, sha256, maxBytes) => {
          const data = await original(key, bytes, sha256, maxBytes);
          if (key === row.objectKey) {
            blocked.enter();
            await blocked.gate;
          }
          return data;
        };
        const pending = fetchApi(publicPath(primary), {}, "");
        try {
          await waitForBarrier(blocked.entered, pending);
          await patch({ nickname: "读取中清除", avatarId: null });
        } finally {
          blocked.release();
          try {
            const response = await pending;
            assert.equal(response.status, 404);
            assert.notEqual(response.headers.get("content-type"), "image/webp");
            await response.body?.cancel();
          } finally {
            storage.readPrivate = original;
          }
        }
      },
    );

    await t.test(
      "头像写入期间注销，完成前复核拒绝 ready 且旧令牌不能继续重试",
      async () => {
        const id = randomUUID();
        const original = storage.putPrivate.bind(storage);
        const blocked = barrier();
        storage.putPrivate = async (key, bytes, mime) => {
          if (key.includes(id) && mime === "image/webp") {
            blocked.enter();
            await blocked.gate;
          }
          await original(key, bytes, mime);
        };
        const pending = upload(id, png, 401, uploadToken);
        try {
          await waitForBarrier(blocked.entered, pending);
          await removeAccount(uploadToken);
        } finally {
          blocked.release();
          try {
            await pending;
          } finally {
            storage.putPrivate = original;
          }
        }
        assert.equal(
          (await prisma.profileAvatar.findUniqueOrThrow({ where: { id } }))
            .status,
          "failed",
        );
        const user = await uploading.readUser();
        assert.ok(user.deletedAt);
        assert.equal(user.avatarUrl, null);
        assert.equal(user.bio, null);
        await upload(id, png, 401, uploadToken);
        await request(`/profile/avatars/${id}`, 404, {}, "");
      },
    );

    await t.test(
      "资料更新验证头像期间注销，迟到更新不能恢复昵称、简介或头像",
      async () => {
        const oldImage = await upload(randomUUID(), png, 201, editToken);
        await patch(
          { nickname: "注销前资料", bio: "注销前简介", avatarId: oldImage.id },
          200,
          editToken,
        );
        const nextImage = await upload(randomUUID(), otherPng, 201, editToken);
        const row = await prisma.profileAvatar.findUniqueOrThrow({
          where: { id: nextImage.id },
        });
        const original = storage.readPrivate.bind(storage);
        const blocked = barrier();
        storage.readPrivate = async (key, bytes, sha256, maxBytes) => {
          const data = await original(key, bytes, sha256, maxBytes);
          if (key === row.objectKey) {
            blocked.enter();
            await blocked.gate;
          }
          return data;
        };
        const pending = patch(
          {
            nickname: "不应恢复的名字",
            bio: "不应恢复的简介",
            avatarId: nextImage.id,
          },
          401,
          editToken,
        );
        try {
          await waitForBarrier(blocked.entered, pending);
          await removeAccount(editToken);
        } finally {
          blocked.release();
          try {
            await pending;
          } finally {
            storage.readPrivate = original;
          }
        }
        const user = await editing.readUser();
        assert.ok(user.deletedAt);
        assert.equal(user.nickname, "已注销用户");
        assert.equal(user.bio, null);
        assert.equal(user.avatarUrl, null);
        await request("/auth/me", 401, {}, editToken);
        await request(previewPath(nextImage), 401, {}, editToken);
        await publicStatus(oldImage, 404);
        await publicStatus(nextImage, 404);
      },
    );

    await t.test(
      "已发布头像读取期间注销，返回前复核账号状态并隐藏所有公开入口",
      async () => {
        const image = await upload(randomUUID(), png, 201, tokenB);
        await patch(
          { nickname: "最后一次发布", avatarId: image.id },
          200,
          tokenB,
        );
        const row = await prisma.profileAvatar.findUniqueOrThrow({
          where: { id: image.id },
        });
        const original = storage.readPrivate.bind(storage);
        const blocked = barrier();
        storage.readPrivate = async (key, bytes, sha256, maxBytes) => {
          const data = await original(key, bytes, sha256, maxBytes);
          if (key === row.objectKey) {
            blocked.enter();
            await blocked.gate;
          }
          return data;
        };
        const pending = fetchApi(publicPath(image), {}, "");
        try {
          await waitForBarrier(blocked.entered, pending);
          await removeAccount(tokenB);
        } finally {
          blocked.release();
          try {
            const response = await pending;
            assert.equal(response.status, 404);
            await response.body?.cancel();
          } finally {
            storage.readPrivate = original;
          }
        }
        await publicStatus(image, 404);
        await request(previewPath(image), 401, {}, tokenB);
      },
    );
  },
);
