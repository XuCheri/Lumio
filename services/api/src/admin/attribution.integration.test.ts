import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient } from "@prisma/client";
import {
  schema,
  DrawResponse,
  type AttributionPage,
  type AttributionRecord,
} from "@lumio/shared";
import { configureHttp } from "../http";
import {
  ADMIN_TEST_PASSWORD,
  createAdminFixture,
} from "../testing/admin-fixture";
import { createGachaFixture } from "../testing/gacha-fixture";
import { postgresIntegrationEnabled } from "../testing/postgres";

test(
  "PostgreSQL + HTTP: 作品多画师、奖池商家归属及抽取历史快照",
  { skip: !postgresIntegrationEnabled() },
  async (t) => {
    const { AppModule } = await import("../app.module");
    const app = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    const prisma = new PrismaClient();
    const admins = await createAdminFixture(prisma);
    const fixture = await createGachaFixture(prisma, { itemStocks: [20, 0] });
    const second = await createGachaFixture(prisma, { itemStocks: [20] });
    t.after(async () => {
      try {
        await app.close();
        await fixture.cleanup();
        await second.cleanup();
        await admins.cleanup();
      } finally {
        await prisma.$disconnect();
      }
    });
    configureHttp(app);
    await app.listen(0, "127.0.0.1");
    const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api`;
    const origin = "http://127.0.0.1:3002";
    let owner = "",
      viewer = "";
    const write = (
      data: object,
      method = "PUT",
      headers: Record<string, string> = {},
    ): RequestInit => ({
      method,
      body: JSON.stringify(data),
      headers: { "content-type": "application/json", origin, ...headers },
    });
    const request = async (
      path: string,
      expected = 200,
      init: RequestInit = {},
    ) => {
      const response = await fetch(base + path, {
        ...init,
        headers: { cookie: owner, ...init.headers },
      });
      const body = (await response.json()) as AttributionRecord &
        AttributionPage;
      assert.equal(
        response.status,
        expected,
        `${path}: ${JSON.stringify(body)}`,
      );
      return { response, body };
    };
    const merchants = [randomUUID(), randomUUID(), randomUUID()];
    const artists = [randomUUID(), randomUUID(), randomUUID()];
    const poolPath = `/admin/attribution/pools/${fixture.poolId}`;
    const items = await prisma.poolItem.findMany({
      where: { versionId: fixture.versionId },
      orderBy: { id: "asc" },
    });
    const productId = items[0]!.productId!;
    const productPath = `/admin/attribution/products/${productId}`;
    const setArtists = async (
      artistIds: string[],
      revision: number,
      status = 200,
    ) =>
      (await request(productPath, status, write({ artistIds, revision })))
        .body as AttributionRecord;
    const setMerchant = async (
      merchantId: string | null,
      revision: number,
      status = 200,
    ) =>
      (await request(poolPath, status, write({ merchantId, revision })))
        .body as AttributionRecord;
    const token = app
      .get(JwtService)
      .sign({ sub: fixture.userId, typ: "access" });
    const auth = { authorization: `Bearer ${token}` };
    const drawInput = {
      poolId: fixture.poolId,
      poolVersionId: fixture.versionId,
      mode: "single",
      idempotencyKey: `attribution-${randomUUID()}`,
    };

    await t.test(
      "拒绝匿名、App 会话、只读账号和错误 Origin 的维护；旧内容保持待补录",
      async () => {
        await request(productPath, 401);
        await request(poolPath, 401, { headers: auth });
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
          { origin: "https://evil.test" },
          { origin: "" },
        ] as Record<string, string>[])
          await request(
            productPath,
            403,
            write({ revision: 1, artistIds: [] }, "PUT", headers),
          );
        assert.deepEqual((await request(productPath)).body.artists, []);
        assert.equal((await request(poolPath)).body.merchant, null);
        const legacy = schema.GachaPool.parse(
          (await request(`/catalog/pools/${fixture.poolId}`)).body,
        );
        assert.equal(legacy.shopName, "Integration shop");
        assert.equal(legacy.merchant, null);
        assert.deepEqual(legacy.artists, []);
        for (const [kind, ids] of [
          ["merchants", merchants],
          ["artists", artists],
        ] as const)
          for (const [i, id] of ids.entries())
            await request(
              `/admin/${kind}`,
              201,
              write(
                {
                  id,
                  displayName: `归属回归-${kind}-${i}`,
                  bio: "",
                  status: i === 2 ? "archived" : "active",
                  ...(kind === "merchants"
                    ? { kind: i === 0 ? "self_operated" : "third_party" }
                    : {}),
                },
                "POST",
              ),
            );
      },
    );
    await t.test(
      "非法字段、重复画师、数量上限、未知和已归档资料均不能写入",
      async () => {
        for (const input of [
          { artistIds: [artists[0], artists[0]] },
          { artistIds: Array.from({ length: 21 }, () => randomUUID()) },
          { artistIds: ["bad"] },
          { artistIds: null },
          { revision: 0 },
          { revision: "1" },
          { revision: 2147483647 },
          { contract: "signed" },
        ])
          await request(
            productPath,
            400,
            write({ revision: 1, artistIds: [], ...input }),
          );
        await request(poolPath, 400, write({ revision: 1 }));
        await request(poolPath, 400, write({ revision: 1, merchantId: "bad" }));
        await setArtists([randomUUID()], 1, 404);
        await setArtists([artists[2]!], 1, 409);
        await setMerchant(randomUUID(), 1, 404);
        await setMerchant(merchants[2]!, 1, 409);
        await request("/admin/attribution/products/missing", 404);
        for (const q of [
          "page=0",
          "pageSize=101",
          "unmapped=no",
          "status=active",
        ])
          await request(`/admin/attribution/products?${q}`, 400);
      },
    );
    await t.test(
      "有序多署名及并发紧邻重试只写一次；两个商家奖池可展示同一画师",
      async () => {
        const [a, b] = await Promise.all([
          setArtists([artists[1]!, artists[0]!], 1),
          setArtists([artists[1]!, artists[0]!], 1),
        ]);
        assert.deepEqual(a, b);
        assert.equal(a.revision, 2);
        assert.deepEqual(
          a.artists.map((a) => a.id),
          [artists[1], artists[0]],
        );
        assert.equal(
          await prisma.adminAuditLog.count({
            where: { targetId: productId, action: "product.artists" },
          }),
          1,
        );
        const [m, n] = await Promise.all([
          setMerchant(merchants[0]!, 1),
          setMerchant(merchants[0]!, 1),
        ]);
        assert.deepEqual(m, n);
        assert.equal(m.revision, 2);
        const otherItem = await prisma.poolItem.findFirstOrThrow({
          where: { versionId: second.versionId },
        });
        await request(
          `/admin/attribution/pools/${second.poolId}`,
          200,
          write({ revision: 1, merchantId: merchants[1] }),
        );
        await request(
          `/admin/attribution/products/${otherItem.productId}`,
          200,
          write({ revision: 1, artistIds: [artists[0]] }),
        );
        const firstPool = schema.GachaPool.parse(
          (await request(`/catalog/pools/${fixture.poolId}`)).body,
        );
        const otherPool = schema.GachaPool.parse(
          (await request(`/catalog/pools/${second.poolId}`)).body,
        );
        assert.equal(firstPool.merchant?.id, merchants[0]);
        assert.equal(otherPool.merchant?.id, merchants[1]);
        assert.equal(firstPool.shopName, "归属回归-merchants-0");
        assert.deepEqual(
          firstPool.currentVersion.items[0]!.artists?.map((a) => a.id),
          [artists[1], artists[0]],
        );
        assert.ok(otherPool.artists?.some((a) => a.id === artists[0]));
        const home = schema.HomeFeed.parse(
          (await request("/catalog/home")).body,
        );
        assert.equal(
          home.freshArtists?.filter((a) => a.id === artists[0]).length,
          1,
        );
        assert.equal(
          home.directPicks.find((p) => p.id === productId)?.artists?.length,
          2,
        );
        const page = (
          await request("/admin/attribution/products?pageSize=1", 200, {
            headers: { cookie: viewer },
          })
        ).body as AttributionPage;
        assert.equal(page.items.length, 1);
        assert.ok(page.total >= 3);
        const unmapped = (
          await request("/admin/attribution/products?unmapped=yes")
        ).body as AttributionPage;
        assert.ok(unmapped.items.every((p) => !p.artists.length));
      },
    );
    let original: ReturnType<typeof DrawResponse.parse>;
    await t.test(
      "真实抽取同时保存商家和画师快照，并产生同一署名的权益",
      async () => {
        original = DrawResponse.parse(
          (await request("/gacha/draw", 201, write(drawInput, "POST", auth)))
            .body,
        );
        assert.deepEqual(
          original.draw.results[0]!.artists?.map((a) => a.id),
          [artists[1], artists[0]],
        );
        assert.equal(original.draw.merchant?.id, merchants[0]);
        const entitlements = schema.Entitlement.array().parse(
          (await request("/me/entitlements", 200, { headers: auth })).body,
        );
        assert.equal(entitlements.length, 1);
        assert.deepEqual(
          entitlements[0]!.artists,
          original.draw.results[0]!.artists,
        );
        assert.deepEqual(entitlements[0]!.merchant, original.draw.merchant);
      },
    );
    await t.test(
      "重排、改归属和更名只更新目录；旧请求不能覆盖，历史和幂等重放保留原快照",
      async () => {
        await setArtists([artists[0]!, artists[1]!], 2);
        await setMerchant(merchants[1]!, 2);
        await setArtists([artists[1]!, artists[0]!], 1, 409);
        await setMerchant(merchants[0]!, 1, 409);
        await prisma.artist.update({
          where: { id: artists[0] },
          data: { displayName: "画师新名称" },
        });
        await prisma.merchant.update({
          where: { id: merchants[0] },
          data: { displayName: "商家新名称" },
        });
        const pool = schema.GachaPool.parse(
          (await request(`/catalog/pools/${fixture.poolId}`)).body,
        );
        assert.equal(pool.artists?.[0]?.displayName, "画师新名称");
        assert.equal(pool.merchant?.id, merchants[1]);
        const replay = DrawResponse.parse(
          (await request("/gacha/draw", 201, write(drawInput, "POST", auth)))
            .body,
        );
        assert.deepEqual(replay.draw, original.draw);
        const history = (await request("/gacha/draws", 200, { headers: auth }))
          .body;
        assert.deepEqual(history.items[0], original.draw);
        const ent = schema.Entitlement.array().parse(
          (await request("/me/entitlements", 200, { headers: auth })).body,
        )[0]!;
        assert.deepEqual(ent.artists, original.draw.results[0]!.artists);
        assert.deepEqual(ent.merchant, original.draw.merchant);
      },
    );
    await t.test(
      "审计失败回滚整组署名和归属；归档保留已有署名，允许清空待补录",
      async () => {
        const trigger = `attribution_fail_${randomUUID().replaceAll("-", "")}`;
        await prisma.$executeRawUnsafe(
          `CREATE FUNCTION "${trigger}"() RETURNS trigger AS $$ BEGIN IF NEW."actorId" = '${admins.owner.id}' AND NEW.action IN ('product.artists','pool.merchant') THEN RAISE EXCEPTION 'test audit failure'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql`,
        );
        await prisma.$executeRawUnsafe(
          `CREATE TRIGGER "${trigger}" BEFORE INSERT ON "AdminAuditLog" FOR EACH ROW EXECUTE FUNCTION "${trigger}"()`,
        );
        try {
          await setArtists([], 3, 500);
          await setMerchant(null, 3, 500);
          assert.equal((await request(productPath)).body.artists.length, 2);
          assert.equal(
            (await request(poolPath)).body.merchant?.id,
            merchants[1],
          );
        } finally {
          await prisma.$executeRawUnsafe(
            `DROP TRIGGER "${trigger}" ON "AdminAuditLog"`,
          );
          await prisma.$executeRawUnsafe(`DROP FUNCTION "${trigger}"()`);
        }
        await prisma.artist.update({
          where: { id: artists[0] },
          data: { status: "archived" },
        });
        assert.equal((await request(productPath)).body.artists.length, 2);
        await setArtists([artists[1]!, artists[0]!], 3);
        await setArtists([], 4);
        await setMerchant(null, 3);
        await setArtists([artists[0]!], 5, 409);
        assert.equal(
          (await request(poolPath)).body.legacyLabel,
          "Integration shop",
        );
        assert.equal(
          await prisma.entitlement.count({ where: { userId: fixture.userId } }),
          1,
        );
      },
    );
  },
);
