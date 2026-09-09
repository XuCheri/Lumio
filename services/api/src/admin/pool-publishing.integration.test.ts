import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient } from "@prisma/client";
import sharp from "sharp";
import type {
  PoolDraftView,
  PoolPublicationHistory,
  GachaPool,
  DrawResponse,
} from "@lumio/shared";
import { configureHttp } from "../http";
import { PrismaService } from "../prisma/prisma.service";
import {
  createAdminFixture,
  ADMIN_TEST_PASSWORD,
} from "../testing/admin-fixture";
import { createGachaFixture } from "../testing/gacha-fixture";
import { createObjectStoreFixture } from "../testing/object-store-fixture";
import { createPoolPublishingFixture } from "../testing/pool-publishing-fixture";
import { postgresIntegrationEnabled } from "../testing/postgres";
import { ObjectStorage } from "../storage/object-storage";

test(
  "PostgreSQL + HTTP + MinIO: 正式发布、不可变快照、抽取权益、停售与失败回滚",
  { skip: !postgresIntegrationEnabled(), timeout: 180000 },
  async (t) => {
    const store = await createObjectStoreFixture();
    Object.assign(process.env, store.env);
    const prisma = new PrismaClient();
    const admins = await createAdminFixture(prisma);
    const gacha = await createGachaFixture(prisma, { initialDiamonds: 1000 });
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
        await prisma.$disconnect();
        await store.cleanup();
      }
    });
    configureHttp(app);
    await app.listen(0, "127.0.0.1");
    const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api`;
    const origin = "http://127.0.0.1:3002";
    const json = (data: object, method = "POST") => ({
      method,
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify(data),
    });
    let owner = "",
      viewer = "";
    for (const role of ["owner", "viewer"] as const) {
      const response = await fetch(
        base + "/admin/auth/login",
        json({
          username: admins[role].username,
          password: ADMIN_TEST_PASSWORD,
        }),
      );
      assert.equal(response.status, 200);
      const cookie = response.headers.get("set-cookie")!.split(";")[0]!;
      if (role === "owner") owner = cookie;
      else viewer = cookie;
    }
    const request = (path: string, init: RequestInit = {}) =>
      fetch(base + path, {
        ...init,
        headers: { cookie: owner, ...init.headers },
      });
    const checked = async <T = PoolDraftView>(
      path: string,
      expected = 200,
      init?: RequestInit,
    ): Promise<T> => {
      const response = await request(path, init);
      const body = await response.json();
      assert.equal(
        response.status,
        expected,
        `${path}: ${JSON.stringify(body)}`,
      );
      return body as T;
    };
    const fixture = await createPoolPublishingFixture(request, origin);
    let draft = fixture.draft;
    const path = `/admin/pool-drafts/${fixture.id}`;
    const publishInput = {
      requestId: randomUUID(),
      draftRevision: 1,
      poolRevision: 0,
    };
    const storage = app.get(ObjectStorage);
    const token = app
      .get(JwtService)
      .sign({ sub: gacha.userId, typ: "access" });
    const draw = (version: string, key = randomUUID()) =>
      request("/gacha/draw", {
        ...json({
          poolId: fixture.id,
          poolVersionId: version,
          mode: "single",
          idempotencyKey: key,
        }),
        headers: { ...json({}).headers, authorization: `Bearer ${token}` },
      });
    const save = async (changes: object) => {
      draft = await checked(
        path,
        200,
        json(
          {
            title: draft.title,
            config: draft.config,
            status: draft.status,
            revision: draft.revision,
            ...changes,
          },
          "PUT",
        ),
      );
    };
    let version1 = "",
      item1 = "";
    await t.test(
      "发布入口只接受 owner 与正确来源，拒绝越权及额外字段",
      async () => {
        for (const headers of [
          { cookie: viewer },
          { cookie: "" },
          { origin: "https://wrong.test" },
        ] as Record<string, string>[]) {
          const response = await request(path + "/publish", {
            ...json(publishInput),
            headers: { ...json({}).headers, ...headers },
          });
          assert.equal(response.status, headers.cookie === "" ? 401 : 403);
        }
        await checked(
          path + "/publish",
          400,
          json({ ...publishInput, stock: 1000 }),
        );
        await checked(`/catalog/pools/${fixture.id}`, 404);
      },
    );
    await t.test(
      "真实素材缺失时发布失败，数据库无半成品；恢复后可重试",
      async () => {
        const variant = await prisma.fileVariant.findFirstOrThrow({
          where: { productId: fixture.productId, kind: "preview" },
        });
        const preview = await storage.readPreview(
          variant.storageKey,
          variant.bytes,
          variant.sha256!,
        );
        await storage.remove(variant.storageKey);
        await checked(path + "/publish", 503, json(publishInput));
        assert.equal(
          await prisma.pool.count({ where: { sourceDraftId: fixture.id } }),
          0,
        );
        await storage.putPrivate(
          variant.storageKey,
          Buffer.from("corrupt preview"),
          variant.mime,
        );
        await checked(path + "/publish", 503, json(publishInput));
        assert.equal(
          await prisma.pool.count({ where: { sourceDraftId: fixture.id } }),
          0,
        );
        await storage.putPrivate(variant.storageKey, preview, variant.mime);
      },
    );
    await t.test(
      "并发及响应丢失重试只发布一版，目录可读真实多画师和题材",
      async () => {
        const responses = await Promise.all([
          request(path + "/publish", json(publishInput)),
          request(path + "/publish", json(publishInput)),
        ]);
        assert.deepEqual(
          responses.map((r) => r.status),
          [201, 201],
        );
        draft = await checked(path);
        version1 = draft.publication!.versionId;
        assert.equal(draft.publication!.version, 1);
        assert.equal(
          await prisma.poolVersion.count({ where: { poolId: fixture.id } }),
          1,
        );
        assert.equal(
          await prisma.adminAuditLog.count({
            where: { action: "pool.publish", targetId: fixture.id },
          }),
          1,
        );
        const pool = await checked<GachaPool>(`/catalog/pools/${fixture.id}`);
        assert.deepEqual(pool.themes, ["古风"]);
        assert.equal(pool.artists!.length, 2);
        assert.equal(pool.merchant!.id, fixture.merchantId);
        assert.equal(pool.unitPrice.amount, 12);
        assert.equal(pool.creatorId, "");
        item1 = pool.currentVersion.items[0]!.id;
        assert.ok(!JSON.stringify(pool).includes("storageKey"));
        assert.equal(
          (await checked<any>("/catalog/home")).featuredPools.some(
            (p: any) => p.id === fixture.id,
          ),
          true,
        );
      },
    );
    await t.test(
      "公开预览是真实可解码的低清水印；母版及草稿预览不外泄",
      async () => {
        const response = await fetch(base + `/catalog/items/${item1}/preview`);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("cache-control"), "no-store");
        const bytes = Buffer.from(await response.arrayBuffer());
        const metadata = await sharp(bytes).metadata();
        assert.equal(metadata.format, "webp");
        assert.ok(metadata.width! <= 640 && metadata.height! <= 640);
        const variant = await prisma.fileVariant.findFirstOrThrow({
          where: { productId: fixture.productId, kind: "preview" },
        });
        assert.notDeepEqual(
          bytes,
          await storage.readPreview(
            variant.storageKey,
            variant.bytes,
            variant.sha256!,
          ),
        );
        assert.equal(
          (await fetch(base + `/catalog/items/${fixture.productId}/preview`))
            .status,
          404,
        );
        assert.equal(
          (await fetch(base + fixture.upload.previewUrl!.slice(4))).status,
          401,
        );
      },
    );
    await t.test(
      "发布快照不受实时署名变更影响；真实抽取扣款和母版权益绑定",
      async () => {
        await prisma.artist.update({
          where: { id: fixture.artistIds[0] },
          data: { displayName: "更新后的画师名称" },
        });
        await prisma.product.update({
          where: { id: fixture.productId },
          data: { title: "之后修改的作品名" },
        });
        const pool = await checked<GachaPool>(`/catalog/pools/${fixture.id}`);
        assert.equal(
          pool.currentVersion.items[0]!.name,
          `${fixture.title}作品`,
        );
        assert.equal(pool.artists![0]!.displayName, `${fixture.title}画师1`);
        const response = await draw(version1);
        assert.equal(response.status, 201, await response.clone().text());
        const receipt = (await response.json()) as DrawResponse;
        assert.equal(receipt.draw.chargedDiamonds, 12);
        const entitlement = await prisma.entitlement.findFirstOrThrow({
          where: { sourceDrawResult: { drawId: receipt.draw.id } },
        });
        assert.equal(entitlement.title, `${fixture.title}作品`);
        assert.equal(entitlement.artworkUploadId, fixture.upload.id);
        assert.equal(
          (entitlement.artistsSnapshot as any[])[0].displayName,
          `${fixture.title}画师1`,
        );
        const owned = await checked<any[]>("/me/assets", 200, {
          headers: { authorization: `Bearer ${token}` },
        });
        assert.equal(
          owned.find((o) => o.itemId === item1).item.artists[0].displayName,
          `${fixture.title}画师1`,
        );
        const preview = await fetch(base + `/catalog/items/${item1}/preview`);
        assert.equal(preview.status, 200);
      },
    );
    await t.test(
      "停售阻止目录和扣款，重开保持剩余库存，旧请求不能撤销新状态",
      async () => {
        const input = {
          poolRevision: draft.publication!.revision,
          status: "ended",
        };
        draft = await checked(path + "/availability", 200, json(input, "PUT"));
        await checked(`/catalog/pools/${fixture.id}`, 404);
        const balance = await prisma.wallet.findUniqueOrThrow({
          where: { userId: gacha.userId },
        });
        assert.equal((await draw(version1)).status, 409);
        assert.equal(
          (
            await prisma.wallet.findUniqueOrThrow({
              where: { userId: gacha.userId },
            })
          ).diamonds,
          balance.diamonds,
        );
        draft = await checked(
          path + "/availability",
          200,
          json(
            { poolRevision: draft.publication!.revision, status: "live" },
            "PUT",
          ),
        );
        await checked(path + "/availability", 409, json(input, "PUT"));
        assert.equal(
          (await prisma.poolItem.findUniqueOrThrow({ where: { id: item1 } }))
            .remainingStock,
          19,
        );
        await checked(
          path + "/publish",
          409,
          json({
            requestId: randomUUID(),
            draftRevision: draft.revision,
            poolRevision: draft.publication!.revision,
          }),
        );
      },
    );
    await t.test(
      "改规则发布新版本；旧版本库存及资产不变，旧版本请求不能扣款",
      async () => {
        await save({
          config: {
            ...draft.config,
            unitPriceAmount: 15,
            themes: ["日系"],
            items: [{ ...draft.config.items[0], stock: 8 }],
          },
        });
        draft = await checked(
          path + "/publish",
          201,
          json({
            requestId: randomUUID(),
            draftRevision: draft.revision,
            poolRevision: draft.publication!.revision,
          }),
        );
        assert.equal(draft.publication!.version, 2);
        assert.equal((await draw(version1)).status, 409);
        assert.equal(
          (await prisma.poolItem.findUniqueOrThrow({ where: { id: item1 } }))
            .remainingStock,
          19,
        );
        const response = await draw(draft.publication!.versionId);
        assert.equal(response.status, 201);
        assert.equal(
          ((await response.json()) as DrawResponse).draw.chargedDiamonds,
          15,
        );
        const history = await checked<PoolPublicationHistory>(
          path + "/publications",
        );
        assert.deepEqual(
          history.map((v) => [
            v.version,
            v.unitPriceAmount,
            v.remainingStock,
            v.current,
          ]),
          [
            [2, 15, 7, true],
            [1, 12, 19, false],
          ],
        );
        await checked(
          `/admin/attribution/pools/${fixture.id}`,
          409,
          json({ revision: 1, merchantId: null }, "PUT"),
        );
        await checked(path + "/publish", 201, json(publishInput));
        assert.equal(
          await prisma.poolVersion.count({ where: { poolId: fixture.id } }),
          2,
        );
      },
    );
    await t.test(
      "审计失败原子回滚新版本及当前指针；草稿和来源仍可恢复",
      async () => {
        await save({ title: `${fixture.title}第三版` });
        const service = app.get(PrismaService);
        const original = service.$transaction.bind(service);
        (service as any).$transaction = (run: any, options: any) =>
          original(async (tx) => {
            const wrapped = new Proxy(tx, {
              get(target, key) {
                return key === "adminAuditLog"
                  ? {
                      ...target.adminAuditLog,
                      create: async () => {
                        throw new Error("audit failure test");
                      },
                    }
                  : Reflect.get(target, key);
              },
            });
            return run(wrapped);
          }, options);
        try {
          await checked(
            path + "/publish",
            500,
            json({
              requestId: randomUUID(),
              draftRevision: draft.revision,
              poolRevision: draft.publication!.revision,
            }),
          );
        } finally {
          service.$transaction = original;
        }
        assert.equal(
          await prisma.poolVersion.count({ where: { poolId: fixture.id } }),
          2,
        );
        assert.equal((await checked(path)).publication!.version, 2);
      },
    );
    await t.test(
      "未来排期发布不提前展示和扣款，缺项和旧修订拒绝发布",
      async () => {
        const future = new Date(Date.now() + 3600000).toISOString();
        await save({ config: { ...draft.config, startsAt: future } });
        draft = await checked(
          path + "/publish",
          201,
          json({
            requestId: randomUUID(),
            draftRevision: draft.revision,
            poolRevision: draft.publication!.revision,
          }),
        );
        await checked(`/catalog/pools/${fixture.id}`, 404);
        assert.equal((await draw(draft.publication!.versionId)).status, 409);
        await save({ config: { ...draft.config, items: [] } });
        await checked(
          path + "/publish",
          400,
          json({
            requestId: randomUUID(),
            draftRevision: draft.revision,
            poolRevision: draft.publication!.revision,
          }),
        );
        assert.equal(
          await prisma.poolVersion.count({ where: { poolId: fixture.id } }),
          3,
        );
      },
    );
    await t.test(
      "新版本切换与旧版抽取并发时，不重复扣款或修改新库存",
      async () => {
        await save({
          config: {
            ...draft.config,
            startsAt: null,
            items: [
              {
                productId: fixture.productId,
                rarity: "normal",
                stock: 10,
                weightBps: 10000,
              },
            ],
          },
        });
        draft = await checked(
          path + "/publish",
          201,
          json({
            requestId: randomUUID(),
            draftRevision: draft.revision,
            poolRevision: draft.publication!.revision,
          }),
        );
        const oldVersion = draft.publication!.versionId;
        const oldItem = await prisma.poolItem.findFirstOrThrow({
          where: { versionId: oldVersion },
        });
        const before = await prisma.wallet.findUniqueOrThrow({
          where: { userId: gacha.userId },
        });
        await save({ config: { ...draft.config, unitPriceAmount: 18 } });
        const [published, purchase] = await Promise.all([
          request(
            path + "/publish",
            json({
              requestId: randomUUID(),
              draftRevision: draft.revision,
              poolRevision: draft.publication!.revision,
            }),
          ),
          draw(oldVersion),
        ]);
        assert.equal(published.status, 201, await published.clone().text());
        assert.ok(
          [201, 409].includes(purchase.status),
          await purchase.clone().text(),
        );
        draft = await checked(path);
        assert.equal(
          (
            await prisma.poolItem.findFirstOrThrow({
              where: { versionId: draft.publication!.versionId },
            })
          ).remainingStock,
          10,
        );
        assert.equal(
          (
            await prisma.poolItem.findUniqueOrThrow({
              where: { id: oldItem.id },
            })
          ).remainingStock,
          purchase.status === 201 ? 9 : 10,
        );
        assert.equal(
          (
            await prisma.wallet.findUniqueOrThrow({
              where: { userId: gacha.userId },
            })
          ).diamonds,
          before.diamonds - (purchase.status === 201 ? 15 : 0),
        );
      },
    );
  },
);
