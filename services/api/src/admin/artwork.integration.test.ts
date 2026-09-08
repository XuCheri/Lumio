import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient } from "@prisma/client";
import type { ArtworkPage, ArtworkView } from "@lumio/shared";
import { configureHttp } from "../http";
import {
  ADMIN_TEST_PASSWORD,
  createAdminFixture,
} from "../testing/admin-fixture";
import { createGachaFixture } from "../testing/gacha-fixture";
import { postgresIntegrationEnabled } from "../testing/postgres";

test(
  "PostgreSQL + HTTP: 作品建档、版本保护及草稿隔离",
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
    const prefix = `建档-${randomUUID().slice(0, 8)}`;
    const input = {
      id: randomUUID(),
      title: `${prefix}-插画`,
      category: "illustration",
      adminNotes: "仅后台可见的制作备注",
    };
    const path = `/admin/artworks/${input.id}`;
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
    const request = async <T = ArtworkView>(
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
        `${url}: ${JSON.stringify(body)}`,
      );
      return { body, response };
    };
    const update = (fields: object = {}) => ({
      title: input.title,
      category: input.category,
      adminNotes: input.adminNotes,
      revision: 1,
      status: "draft",
      ...fields,
    });
    const existingItem = await prisma.poolItem.findFirstOrThrow({
      where: { versionId: fixture.versionId },
    });
    const oldProduct = await prisma.product.findUniqueOrThrow({
      where: { id: existingItem.productId! },
    });
    const token = app
      .get(JwtService)
      .sign({ sub: fixture.userId, typ: "access" });

    await t.test(
      "匿名、App 令牌、只读账号和错误来源不能写；历史作品不被重写",
      async () => {
        await request("/admin/artworks", 401);
        await request("/admin/artworks", 401, {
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
          await request("/admin/artworks", 403, write(input, "POST", headers));
        const legacy = (await request(`/admin/artworks/${oldProduct.id}`)).body;
        assert.equal(legacy.status, "legacy");
        assert.equal(legacy.editable, false);
        await request(`/admin/artworks/${oldProduct.id}`, 409, write(update()));
        assert.deepEqual(
          await prisma.product.findUnique({ where: { id: oldProduct.id } }),
          oldProduct,
        );
        assert.equal(
          (
            await request<ArtworkPage>("/admin/artworks", 200, {
              headers: { cookie: viewer },
            })
          ).response.headers.get("cache-control"),
          "no-store",
        );
      },
    );
    await t.test(
      "字段、分类、版本及分页校验严格，客户端不能自行发布或指定文件",
      async () => {
        for (const fields of [
          { id: "bad" },
          { title: " " },
          { title: "长".repeat(81) },
          { category: "watermark_flow" },
          { adminNotes: "长".repeat(2001) },
          { managementStatus: "legacy" },
          { status: "legacy" },
          { coverUrl: "https://invalid.test/master.png" },
          { commercialAllowed: true },
        ])
          await request(
            "/admin/artworks",
            400,
            write({ ...input, ...fields }, "POST"),
          );
        for (const query of [
          "page=0",
          "pageSize=101",
          "status=live",
          "q=" + "a".repeat(81),
          "unknown=1",
        ])
          await request(`/admin/artworks?${query}`, 400);
        await request("/admin/artworks/missing", 404);
        assert.equal(
          await prisma.product.count({ where: { id: input.id } }),
          0,
        );
      },
    );
    await t.test(
      "并发新建和丢失响应重试仅创建一条记录及审计，草稿默认不商用且无母版",
      async () => {
        const results = await Promise.all(
          [0, 1].map(() =>
            request(
              "/admin/artworks",
              201,
              write({ ...input, title: ` ${input.title} ` }, "POST"),
            ),
          ),
        );
        assert.deepEqual(results[0]!.body, results[1]!.body);
        assert.equal(results[0]!.body.status, "draft");
        assert.equal(results[0]!.body.editable, true);
        assert.equal(results[0]!.body.fileCount, 0);
        await request("/admin/artworks", 201, write(input, "POST"));
        await request(
          "/admin/artworks",
          409,
          write({ ...input, title: "不同内容" }, "POST"),
        );
        assert.equal(
          await prisma.adminAuditLog.count({
            where: { targetId: input.id, action: "artwork.create" },
          }),
          1,
        );
        const product = await prisma.product.findUniqueOrThrow({
          where: { id: input.id },
        });
        assert.equal(product.commercialAllowed, false);
        assert.equal(product.coverUrl, null);
        assert.equal(product.priceCny, null);
        const second = {
          ...input,
          id: randomUUID(),
          title: `${prefix}-头像`,
          category: "avatar",
        };
        await request("/admin/artworks", 201, write(second, "POST"));
        const firstPage = (
          await request<ArtworkPage>(
            `/admin/artworks?q=${encodeURIComponent(prefix)}&status=draft&pageSize=1`,
          )
        ).body;
        const secondPage = (
          await request<ArtworkPage>(
            `/admin/artworks?q=${encodeURIComponent(prefix)}&status=draft&pageSize=1&page=2`,
          )
        ).body;
        assert.equal(firstPage.total, 2);
        assert.equal(firstPage.items.length, 1);
        assert.notEqual(firstPage.items[0]!.id, secondPage.items[0]!.id);
        for (const fields of [
          { revision: 0 },
          { revision: "1" },
          { revision: 2147483647 },
          { status: "legacy" },
          { id: randomUUID() },
        ])
          await request(path, 400, write(update(fields)));
        await request(path, 403, write(update(), "PUT", { cookie: viewer }));
      },
    );
    await t.test(
      "归档和恢复保留资料、署名；紧邻重试不重复审计，陈旧并发写入返回冲突",
      async () => {
        const artistId = randomUUID();
        await request(
          "/admin/artists",
          201,
          write(
            {
              id: artistId,
              displayName: `${prefix}-画师`,
              bio: "",
              status: "active",
            },
            "POST",
          ),
        );
        await request(
          `/admin/attribution/products/${input.id}`,
          200,
          write({ revision: 1, artistIds: [artistId] }),
        );
        const archived = await request(
          path,
          200,
          write(update({ status: "archived" })),
        );
        assert.equal(archived.body.revision, 2);
        assert.equal(archived.body.artists[0]!.id, artistId);
        assert.deepEqual(
          (await request(path, 200, write(update({ status: "archived" }))))
            .body,
          archived.body,
        );
        const archivedList = (
          await request<ArtworkPage>(
            `/admin/artworks?q=${encodeURIComponent(prefix)}&status=archived`,
          )
        ).body;
        assert.equal(archivedList.total, 1);
        await request(path, 200, write(update({ revision: 2 })));
        await request(path, 409, write(update({ status: "archived" })));
        const responses = await Promise.all(
          ["甲", "乙"].map((suffix) =>
            fetch(base + path, {
              ...write(update({ revision: 3, adminNotes: suffix })),
              headers: {
                origin,
                cookie: owner,
                "content-type": "application/json",
              },
            }),
          ),
        );
        assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
        assert.equal((await request(path)).body.revision, 4);
        assert.equal(
          await prisma.adminAuditLog.count({
            where: { targetId: input.id, action: "artwork.update" },
          }),
          3,
        );
      },
    );
    await t.test(
      "即使错误关联到在售奖池，草稿和归档作品也不公开、不扣费、不生成权益",
      async () => {
        const before = (await request(path)).body;
        await prisma.poolItem.update({
          where: { id: existingItem.id },
          data: { productId: input.id },
        });
        try {
          for (const state of ["draft", "archived"] as const) {
            await prisma.product.update({
              where: { id: input.id },
              data: { managementStatus: state },
            });
            const record = (await request(path)).body;
            assert.equal(record.editable, false);
            assert.equal(record.poolItemCount, 1);
            await request(
              path,
              409,
              write(
                update({ revision: 4, status: state, title: "不能修改引用" }),
              ),
            );
            assert.deepEqual(
              (await request<object[]>("/catalog/pools")).body,
              [],
            );
            await request(`/catalog/pools/${fixture.poolId}`, 404);
            const home = (
              await request<{
                directPicks: unknown[];
                featuredPools: unknown[];
                freshCreators: unknown[];
              }>("/catalog/home")
            ).body;
            assert.deepEqual(home.directPicks, []);
            assert.deepEqual(home.featuredPools, []);
            assert.deepEqual(home.freshCreators, []);
            assert.deepEqual(
              (await request<unknown[]>("/catalog/creators")).body,
              [],
            );
            await request(
              "/gacha/draw",
              422,
              write(
                {
                  poolId: fixture.poolId,
                  poolVersionId: fixture.versionId,
                  mode: "single",
                  idempotencyKey: randomUUID(),
                },
                "POST",
                { authorization: `Bearer ${token}` },
              ),
            );
          }
          assert.equal(
            (
              await prisma.wallet.findUniqueOrThrow({
                where: { userId: fixture.userId },
              })
            ).diamonds,
            1000,
          );
          assert.equal(
            (
              await prisma.poolItem.findUniqueOrThrow({
                where: { id: existingItem.id },
              })
            ).remainingStock,
            20,
          );
          assert.equal(
            await prisma.entitlement.count({
              where: { userId: fixture.userId },
            }),
            0,
          );
          assert.equal(
            await prisma.gachaDraw.count({ where: { userId: fixture.userId } }),
            0,
          );
        } finally {
          await prisma.poolItem.update({
            where: { id: existingItem.id },
            data: { productId: existingItem.productId },
          });
          await prisma.product.update({
            where: { id: input.id },
            data: { managementStatus: before.status },
          });
        }
        const file = await prisma.fileVariant.create({
          data: {
            productId: input.id,
            kind: "original_master",
            storageKey: `test/${randomUUID()}`,
            mime: "image/png",
            bytes: 100,
          },
        });
        try {
          assert.equal((await request(path)).body.editable, false);
          await request(
            path,
            409,
            write(update({ revision: 4, title: "不能改交付资料" })),
          );
        } finally {
          await prisma.fileVariant.delete({ where: { id: file.id } });
        }
      },
    );
    await t.test(
      "新增外键引用与编辑串行，审计失败会回滚新建及编辑",
      async () => {
        let release!: () => void, acquired!: () => void;
        const held = new Promise<void>((resolve) => {
          acquired = resolve;
        });
        const finish = new Promise<void>((resolve) => {
          release = resolve;
        });
        const holder = prisma.$transaction(async (tx) => {
          await tx.poolItem.update({
            where: { id: existingItem.id },
            data: { productId: input.id },
          });
          acquired();
          await finish;
        });
        await held;
        const edit = request(
          path,
          409,
          write(update({ revision: 4, title: "并发引用不可覆盖" })),
        );
        let observedLockWait = false;
        try {
          const deadline = Date.now() + 3000;
          while (Date.now() < deadline) {
            const waiting = await prisma.$queryRaw<{ count: bigint }[]>`
              SELECT count(*) FROM pg_stat_activity
              WHERE datname = current_database() AND wait_event_type = 'Lock'
              AND query LIKE '%"Product"%FOR UPDATE%'
            `;
            if (Number(waiting[0]?.count) > 0) {
              observedLockWait = true;
              break;
            }
            await new Promise((resolve) => setTimeout(resolve, 20));
          }
        } finally {
          release();
          await holder;
        }
        await edit;
        assert.equal(
          observedLockWait,
          true,
          "编辑必须等待正在提交的作品外键引用",
        );
        await prisma.poolItem.update({
          where: { id: existingItem.id },
          data: { productId: existingItem.productId },
        });
        const trigger = `artwork_fail_${randomUUID().replaceAll("-", "")}`;
        await prisma.$executeRawUnsafe(
          `CREATE FUNCTION "${trigger}"() RETURNS trigger AS $$ BEGIN IF NEW."actorId" = '${admins.owner.id}' AND NEW.action IN ('artwork.create','artwork.update') THEN RAISE EXCEPTION 'test audit failure'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql`,
        );
        await prisma.$executeRawUnsafe(
          `CREATE TRIGGER "${trigger}" BEFORE INSERT ON "AdminAuditLog" FOR EACH ROW EXECUTE FUNCTION "${trigger}"()`,
        );
        const failedId = randomUUID();
        const before = (await request(path)).body;
        try {
          await request(
            "/admin/artworks",
            500,
            write({ ...input, id: failedId }, "POST"),
          );
          await request(
            path,
            500,
            write(update({ revision: 4, title: "应当回滚" })),
          );
          assert.equal(
            await prisma.product.count({ where: { id: failedId } }),
            0,
          );
          assert.deepEqual((await request(path)).body, before);
        } finally {
          await prisma.$executeRawUnsafe(
            `DROP TRIGGER "${trigger}" ON "AdminAuditLog"`,
          );
          await prisma.$executeRawUnsafe(`DROP FUNCTION "${trigger}"()`);
        }
      },
    );
  },
);
