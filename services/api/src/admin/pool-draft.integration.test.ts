import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient } from "@prisma/client";
import type {
  PoolDraftView,
  PoolDraftPage,
  PoolDraftConfig,
} from "@lumio/shared";
import { configureHttp } from "../http";
import {
  ADMIN_TEST_PASSWORD,
  createAdminFixture,
} from "../testing/admin-fixture";
import { createGachaFixture } from "../testing/gacha-fixture";
import { postgresIntegrationEnabled } from "../testing/postgres";

test(
  "PostgreSQL + HTTP: 奖池草稿管理和公开数据隔离",
  { skip: !postgresIntegrationEnabled() },
  async (t) => {
    const { AppModule } = await import("../app.module");
    const app = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    const prisma = new PrismaClient();
    const admins = await createAdminFixture(prisma);
    const fixture = await createGachaFixture(prisma, { itemStocks: [20] });
    t.after(async () => {
      try {
        await app.close();
        await fixture.cleanup();
        await admins.cleanup();
      } finally {
        await prisma.$disconnect();
      }
    });
    configureHttp(app);
    await app.listen(0, "127.0.0.1");
    const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api`;
    const origin = "http://127.0.0.1:3002";
    const prefix = `筹备-${randomUUID().slice(0, 8)}`;
    const config: PoolDraftConfig = {
      merchantId: null,
      tier: "standard",
      currency: "diamond",
      unitPriceAmount: null,
      startsAt: null,
      endsAt: null,
      pityEvery: null,
      themes: [],
      items: [],
      adminNotes: "内部备注",
    };
    const input = { id: randomUUID(), title: prefix, config };
    const path = `/admin/pool-drafts/${input.id}`;
    let owner = "",
      viewer = "";
    const write = (
      data: object,
      method = "PUT",
      headers: Record<string, string> = {},
    ): RequestInit => ({
      method,
      headers: { origin, "content-type": "application/json", ...headers },
      body: JSON.stringify(data),
    });
    const raw = (url: string, init: RequestInit = {}) =>
      fetch(base + url, {
        ...init,
        headers: { cookie: owner, ...init.headers },
      });
    const request = async <T = PoolDraftView>(
      url: string,
      expected = 200,
      init: RequestInit = {},
    ) => {
      const response = await raw(url, init);
      const body = (await response.json()) as T;
      assert.equal(
        response.status,
        expected,
        `${url}: ${JSON.stringify(body)}`,
      );
      return { body, response };
    };
    const update = (record: PoolDraftView, changes: object = {}) => ({
      title: record.title,
      config: record.config,
      status: record.status,
      revision: record.revision,
      ...changes,
    });

    await t.test(
      "游客、App 令牌、只读角色、错误来源均不能维护草稿",
      async () => {
        await request("/admin/pool-drafts", 401);
        const token = app
          .get(JwtService)
          .sign({ sub: fixture.userId, typ: "access" });
        await request("/admin/pool-drafts", 401, {
          headers: { authorization: `Bearer ${token}` },
        });
        for (const role of ["owner", "viewer"] as const) {
          const { response } = await request(
            "/admin/auth/login",
            200,
            write(
              {
                username: admins[role].username,
                password: ADMIN_TEST_PASSWORD,
              },
              "POST",
              { cookie: "" },
            ),
          );
          const cookie = response.headers.get("set-cookie")!.split(";")[0]!;
          if (role === "owner") owner = cookie;
          else viewer = cookie;
        }
        for (const headers of [
          { cookie: viewer },
          { origin: "https://invalid.test" },
          { origin: "" },
        ] as Record<string, string>[])
          await request(
            "/admin/pool-drafts",
            403,
            write(input, "POST", headers),
          );
        assert.equal(
          (
            await request("/admin/pool-drafts", 200, {
              headers: { cookie: viewer },
            })
          ).response.headers.get("cache-control"),
          "no-store",
        );
      },
    );
    await t.test(
      "HTTP 深层输入、分页及标识校验，不接受客户端发布状态",
      async () => {
        for (const fields of [
          { title: " " },
          { id: "bad" },
          { status: "live" },
          {
            config: {
              ...config,
              items: [
                {
                  productId: "p",
                  rarity: "normal",
                  stock: -1,
                  weightBps: 10000,
                },
              ],
            },
          },
          { config: { ...config, merchantId: "bad" } },
          { config: { ...config, storageKey: "private/master" } },
        ])
          await request(
            "/admin/pool-drafts",
            400,
            write({ ...input, ...fields }, "POST"),
          );
        for (const q of [
          "page=0",
          "pageSize=101",
          "status=live",
          "unknown=1",
          "q=" + "a".repeat(81),
        ])
          await request(`/admin/pool-drafts?${q}`, 400);
        await request("/admin/pool-drafts/bad", 400);
        await request(`/admin/pool-drafts/${randomUUID()}`, 404);
        assert.equal(
          await prisma.poolDraft.count({ where: { id: input.id } }),
          0,
        );
      },
    );
    await t.test(
      "并发创建及重试只产生一个草稿和审计，不完整内容明确列缺项",
      async () => {
        const results = await Promise.all(
          [0, 1].map(() =>
            request("/admin/pool-drafts", 201, write(input, "POST")),
          ),
        );
        assert.deepEqual(results[0]!.body, results[1]!.body);
        assert.equal(results[0]!.body.revision, 1);
        assert.equal(results[0]!.body.preparationIssues.length, 4);
        await request("/admin/pool-drafts", 201, write(input, "POST"));
        await request(
          "/admin/pool-drafts",
          409,
          write({ ...input, title: "其他名称" }, "POST"),
        );
        assert.equal(
          await prisma.adminAuditLog.count({
            where: { targetId: input.id, action: "pool-draft.create" },
          }),
          1,
        );
      },
    );
    await t.test(
      "并发修订、重试与归档恢复不覆盖新状态，搜索分页一致",
      async () => {
        let record = (await request(path)).body;
        await request(
          path,
          403,
          write(update(record), "PUT", { cookie: viewer }),
        );
        const responses = await Promise.all(
          ["甲", "乙"].map((suffix) =>
            raw(path, write(update(record, { title: prefix + suffix }))),
          ),
        );
        assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
        const winner = (await responses
          .find((r) => r.status === 200)!
          .json()) as PoolDraftView;
        await request(
          path,
          200,
          write(update(record, { title: winner.title })),
        );
        record = winner;
        for (const fields of [
          { revision: "2" },
          { revision: 0 },
          { status: "live" },
          { id: randomUUID() },
        ])
          await request(path, 400, write(update(record, fields)));
        const archived = (
          await request(
            path,
            200,
            write(update(record, { status: "archived" })),
          )
        ).body;
        assert.equal(archived.revision, 3);
        const listed = (
          await request<PoolDraftPage>(
            `/admin/pool-drafts?q=${encodeURIComponent(prefix)}&status=archived&pageSize=1`,
          )
        ).body;
        assert.equal(listed.total, 1);
        assert.equal(listed.items[0]!.id, input.id);
        assert.equal(
          (
            await request<PoolDraftPage>(
              `/admin/pool-drafts?q=${encodeURIComponent(prefix)}&status=archived&pageSize=1&page=2`,
            )
          ).body.items.length,
          0,
        );
        await request(path, 200, write(update(archived, { status: "draft" })));
        await request(path, 409, write(update(record, { status: "archived" })));
        assert.equal(
          await prisma.adminAuditLog.count({
            where: { targetId: input.id, action: "pool-draft.update" },
          }),
          3,
        );
      },
    );
    await t.test(
      "实时核验作品母版、署名、商家合作、失效依赖，草稿可保留以便修复",
      async () => {
        const productId = randomUUID(),
          merchantId = randomUUID(),
          artistId = randomUUID();
        await request(
          "/admin/artworks",
          201,
          write(
            {
              id: productId,
              title: prefix + "作品",
              category: "illustration",
              adminNotes: "",
            },
            "POST",
          ),
        );
        await request(
          "/admin/merchants",
          201,
          write(
            {
              id: merchantId,
              displayName: prefix + "商家",
              kind: "self_operated",
              bio: "",
              status: "active",
            },
            "POST",
          ),
        );
        await request(
          "/admin/artists",
          201,
          write(
            {
              id: artistId,
              displayName: prefix + "画师",
              bio: "",
              status: "active",
            },
            "POST",
          ),
        );
        let record = (await request(path)).body;
        const filled = {
          ...config,
          merchantId,
          unitPriceAmount: 12,
          items: [
            { productId, rarity: "rare" as const, stock: 10, weightBps: 10000 },
          ],
          themes: ["古风"],
        };
        record = (
          await request(path, 200, write(update(record, { config: filled })))
        ).body;
        assert(record.preparationIssues.some((i) => i.includes("母版")));
        assert(record.preparationIssues.some((i) => i.includes("署名")));
        await request(
          `/admin/attribution/products/${productId}`,
          200,
          write({ revision: 1, artistIds: [artistId] }),
        );
        assert(
          (await request(path)).body.preparationIssues.some((i) =>
            i.includes("尚未关联商家"),
          ),
        );
        await prisma.merchantArtist.create({
          data: { merchantId, artistId, status: "linked" },
        });
        const uploadId = randomUUID();
        // 合成元数据夹具仅测试引用核验，实际字节上传由 artwork-media 集成测试覆盖。
        await prisma.artworkUpload.create({
          data: {
            id: uploadId,
            productId,
            actorId: admins.owner.id,
            requestRevision: 0,
            status: "ready",
            metadata: {},
          },
        });
        await prisma.product.update({
          where: { id: productId },
          data: { currentUploadId: uploadId },
        });
        for (const kind of ["original_master", "preview"] as const)
          await prisma.fileVariant.create({
            data: {
              productId,
              artworkUploadId: uploadId,
              kind,
              storageKey: `test/${uploadId}/${kind}`,
              mime: "image/png",
              bytes: 1,
            },
          });
        assert.deepEqual((await request(path)).body.preparationIssues, []);
        await prisma.artist.update({
          where: { id: artistId },
          data: { status: "archived" },
        });
        await prisma.merchantArtist.update({
          where: { merchantId_artistId: { merchantId, artistId } },
          data: { status: "unlinked" },
        });
        const changed = (await request(path)).body;
        assert(changed.preparationIssues.some((i) => i.includes("已归档")));
        assert(
          changed.preparationIssues.some((i) => i.includes("尚未关联商家")),
        );
        assert.equal(changed.revision, record.revision);
        await request(
          path,
          200,
          write(
            update(changed, {
              config: {
                ...filled,
                items: [
                  ...filled.items,
                  {
                    productId: "already-deleted",
                    rarity: "normal",
                    stock: 1,
                    weightBps: 1,
                  },
                ],
              },
            }),
          ),
        );
        assert(
          (await request(path)).body.preparationIssues.some((i) =>
            i.includes("已不存在"),
          ),
        );
      },
    );
    await t.test(
      "保存和归档不改变公开奖池、库存、钱包、资产或预览授权",
      async () => {
        const before = await prisma.pool.findMany({
          include: { versions: { include: { items: true } } },
        });
        const wallet = await prisma.wallet.findUnique({
          where: { userId: fixture.userId },
        });
        const publicBefore = (await request<object[]>("/catalog/pools")).body;
        const record = (await request(path)).body;
        await request(path, 200, write(update(record, { status: "archived" })));
        assert.deepEqual(
          (await request<object[]>("/catalog/pools")).body,
          publicBefore,
        );
        await request(`/catalog/pools/${input.id}`, 404);
        assert.deepEqual(
          await prisma.pool.findMany({
            include: { versions: { include: { items: true } } },
          }),
          before,
        );
        assert.deepEqual(
          await prisma.wallet.findUnique({ where: { userId: fixture.userId } }),
          wallet,
        );
        assert.equal(
          await prisma.entitlement.count({ where: { userId: fixture.userId } }),
          0,
        );
        assert(
          !JSON.stringify((await request(path)).body).includes("storageKey"),
        );
      },
    );
    await t.test("审计插入失败会回滚草稿创建和修改", async () => {
      const record = (await request(path)).body;
      await prisma.$executeRawUnsafe(
        `CREATE FUNCTION pool_draft_audit_failure() RETURNS trigger AS $$ BEGIN IF NEW.action LIKE 'pool-draft.%' THEN RAISE EXCEPTION 'synthetic pool draft audit failure'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql`,
      );
      await prisma.$executeRawUnsafe(
        `CREATE TRIGGER pool_draft_audit_failure BEFORE INSERT ON "AdminAuditLog" FOR EACH ROW EXECUTE FUNCTION pool_draft_audit_failure()`,
      );
      try {
        const failedId = randomUUID();
        await request(
          "/admin/pool-drafts",
          500,
          write({ ...input, id: failedId }, "POST"),
        );
        assert.equal(
          await prisma.poolDraft.count({ where: { id: failedId } }),
          0,
        );
        await request(path, 500, write(update(record, { title: "必须回滚" })));
        assert.deepEqual((await request(path)).body, record);
      } finally {
        await prisma.$executeRawUnsafe(
          `DROP TRIGGER pool_draft_audit_failure ON "AdminAuditLog"`,
        );
        await prisma.$executeRawUnsafe(
          `DROP FUNCTION pool_draft_audit_failure()`,
        );
      }
    });
  },
);
