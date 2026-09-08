import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient } from "@prisma/client";
import {
  PublicHomeAds,
  type HomeAdPage,
  type HomeAdView,
  type CreateHomeAdInput,
  type UpdateHomeAdInput,
} from "@lumio/shared";
import { configureHttp } from "../http";
import {
  createAdminFixture,
  ADMIN_TEST_PASSWORD,
} from "../testing/admin-fixture";
import { createGachaFixture } from "../testing/gacha-fixture";
import { postgresIntegrationEnabled } from "../testing/postgres";
import { HomeAdsService } from "./home-ads.service";

test(
  "PostgreSQL + HTTP: 首页广告维护、发布可见性和并发一致性",
  { skip: !postgresIntegrationEnabled() },
  async (t) => {
    const { AppModule } = await import("../app.module");
    const app = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    const prisma = new PrismaClient();
    const admins = await createAdminFixture(prisma);
    const fixture = await createGachaFixture(prisma);
    const adIds = new Set<string>();
    const artists: string[] = [];
    const merchants: string[] = [];
    t.after(async () => {
      try {
        await app.close();
        await prisma.homeAdvertisement.deleteMany({
          where: { id: { in: [...adIds] } },
        });
        await admins.cleanup();
        await fixture.cleanup();
        await prisma.artist.deleteMany({ where: { id: { in: artists } } });
        await prisma.merchant.deleteMany({ where: { id: { in: merchants } } });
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
    const prefix = `首页-${randomUUID().slice(0, 8)}`;
    const seed: CreateHomeAdInput = {
      id: randomUUID(),
      title: prefix,
      subtitle: "正式活动",
      imageUrl: "https://images.example.com/banner.jpg",
      placement: "hero",
      sortOrder: 0,
      targetKind: "mall",
      targetId: null,
      startsAt: null,
      endsAt: null,
    };
    const write = (
      body: object,
      method = "PUT",
      headers: Record<string, string> = {},
    ): RequestInit => ({
      method,
      headers: { origin, "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
    const request = async <T = HomeAdView>(
      path: string,
      status = 200,
      init: RequestInit = {},
    ) => {
      const response = await fetch(base + path, {
        ...init,
        headers: { cookie: owner, ...init.headers },
      });
      const body = (await response.json()) as T;
      assert.equal(response.status, status, `${path}: ${JSON.stringify(body)}`);
      return { body, response };
    };
    const create = async (patch: Partial<CreateHomeAdInput> = {}) => {
      const data = { ...seed, id: randomUUID(), ...patch };
      adIds.add(data.id);
      return (await request("/admin/home-ads", 201, write(data, "POST"))).body;
    };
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
      patch: Partial<UpdateHomeAdInput> = {},
      status = 200,
    ) =>
      (
        await request(
          `/admin/home-ads/${row.id}`,
          status,
          write(updateInput(row, patch)),
        )
      ).body;
    const feed = async () => {
      const r = await request<PublicHomeAds>("/catalog/home-ads");
      assert.equal(r.response.headers.get("cache-control"), "no-store");
      return PublicHomeAds.parse(r.body);
    };
    let main: HomeAdView;
    await t.test(
      "匿名、用户 JWT、viewer、错误来源和缺失来源不能维护广告",
      async () => {
        await request("/admin/home-ads", 401);
        const jwt = app
          .get(JwtService)
          .sign({ sub: fixture.userId, typ: "access" });
        await request("/admin/home-ads", 401, {
          headers: { authorization: `Bearer ${jwt}` },
        });
        for (const role of ["owner", "viewer"] as const) {
          const r = await request(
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
          const cookie = r.response.headers.get("set-cookie")!.split(";")[0]!;
          if (role === "owner") owner = cookie;
          else viewer = cookie;
        }
        for (const headers of [
          { cookie: viewer },
          { origin: "https://invalid.example.com" },
          { origin: "" },
        ] as Record<string, string>[])
          await request("/admin/home-ads", 403, write(seed, "POST", headers));
        assert.equal(
          (
            await request("/admin/home-ads", 200, {
              headers: { cookie: viewer },
            })
          ).response.headers.get("cache-control"),
          "no-store",
        );
      },
    );
    await t.test(
      "字段、图片、目标、时间与分页严格校验，创建不能直接发布",
      async () => {
        for (const patch of [
          { title: " " },
          { id: "bad" },
          { status: "live" },
          { sortOrder: -1 },
          { sortOrder: 0.5 },
          { placement: "unknown" },
          { imageUrl: "javascript:alert(1)" },
          { imageUrl: "https://127.0.0.1/a.png" },
          { imageUrl: "http://example.com/a.jpg" },
          { targetKind: "external" },
          { targetKind: "pool", targetId: "../login" },
          { targetKind: "pool" },
          { targetId: "extra" },
          { startsAt: "2026-10-02T00:00:00Z", endsAt: "2026-10-01T00:00:00Z" },
          { href: "https://evil.example.com" },
        ])
          await request(
            "/admin/home-ads",
            400,
            write({ ...seed, ...patch }, "POST"),
          );
        for (const query of [
          "page=0",
          "pageSize=101",
          "placement=bad",
          "status=bad",
          "q=" + "x".repeat(81),
        ])
          await request("/admin/home-ads?" + query, 400);
        await request("/admin/home-ads/targets?kind=external", 400);
        await request("/admin/home-ads/missing", 404);
      },
    );
    await t.test(
      "保存响应丢失可重试，仅创建一条广告和审计；草稿不公开",
      async () => {
        main = await create();
        const data = { ...seed, id: main.id };
        const replay = (
          await request("/admin/home-ads", 201, write(data, "POST"))
        ).body;
        assert.equal(replay.id, main.id);
        assert.equal(replay.revision, 1);
        assert.equal(
          await prisma.adminAuditLog.count({
            where: { action: "home-ad.create", targetId: main.id },
          }),
          1,
        );
        await request(
          "/admin/home-ads",
          409,
          write({ ...data, title: "不同内容" }, "POST"),
        );
        assert.equal(
          (await feed()).items.some((ad) => ad.id === main.id),
          false,
        );
      },
    );
    await t.test("上架进入匿名公开接口，后台修订和审计字段不泄漏", async () => {
      main = await update(main, { status: "live" });
      const { body } = await request<PublicHomeAds>("/catalog/home-ads", 200, {
        headers: { cookie: "" },
      });
      const ad = body.items.find((ad) => ad.id === main.id)!;
      assert.ok(ad);
      assert.equal(ad.title, main.title);
      assert.equal(ad.imageUrl, seed.imageUrl);
      assert.deepEqual(
        Object.keys(ad).sort(),
        [
          "id",
          "title",
          "subtitle",
          "imageUrl",
          "placement",
          "sortOrder",
          "targetKind",
          "targetId",
          "endsAt",
        ].sort(),
      );
      assert.equal(
        (await request(`/admin/home-ads/${main.id}`)).body.visibility,
        "visible",
      );
    });
    await t.test(
      "未来排期在开始时生效，结束边界即隐藏，过期不能重新上架",
      async () => {
        const start = new Date(Date.now() + 86400000);
        const end = new Date(start.getTime() + 60000);
        let row = await create({
          startsAt: start.toISOString(),
          endsAt: end.toISOString(),
        });
        row = await update(row, { status: "live" });
        assert.equal(row.visibility, "scheduled");
        const service = app.get(HomeAdsService);
        const present = async (now: Date) =>
          (await service.publicFeed(now)).items.some((ad) => ad.id === row.id);
        assert.equal(await present(new Date(start.getTime() - 1)), false);
        assert.equal(await present(start), true);
        assert.equal(await present(new Date(end.getTime() - 1)), true);
        assert.equal(await present(end), false);
        const expired = await create({
          endsAt: new Date(Date.now() - 1000).toISOString(),
        });
        await update(expired, { status: "live" }, 400);
      },
    );
    await t.test(
      "奖池目标只使用公开目录，下架或过期后广告自动隐藏",
      async () => {
        const options = (
          await request<{ id: string }[]>("/admin/home-ads/targets?kind=pool")
        ).body;
        assert.ok(options.some((o) => o.id === fixture.poolId));
        const invalid = await create({
          targetKind: "pool",
          targetId: "missing-pool",
        });
        await update(invalid, { status: "live" }, 400);
        let row = await create({
          targetKind: "pool",
          targetId: fixture.poolId,
        });
        row = await update(row, { status: "live" });
        assert.ok((await feed()).items.some((a) => a.id === row.id));
        try {
          await prisma.pool.update({
            where: { id: fixture.poolId },
            data: { status: "draft" },
          });
          assert.equal(
            (await feed()).items.some((a) => a.id === row.id),
            false,
          );
          assert.equal(
            (await request(`/admin/home-ads/${row.id}`)).body.visibility,
            "unavailable",
          );
          await prisma.pool.update({
            where: { id: fixture.poolId },
            data: { status: "live", endsAt: new Date(Date.now() - 1000) },
          });
          assert.equal(
            (await feed()).items.some((a) => a.id === row.id),
            false,
          );
        } finally {
          await prisma.pool.update({
            where: { id: fixture.poolId },
            data: { status: "live", endsAt: null },
          });
        }
      },
    );
    await t.test(
      "画师和商家需要公开作品且未归档，目标名称由真实资料提供",
      async () => {
        const artist = await prisma.artist.create({
          data: { displayName: prefix + "画师" },
        });
        artists.push(artist.id);
        const merchant = await prisma.merchant.create({
          data: { displayName: prefix + "商家", kind: "self_operated" },
        });
        merchants.push(merchant.id);
        const item = await prisma.poolItem.findFirstOrThrow({
          where: { versionId: fixture.versionId },
        });
        await prisma.productArtist.create({
          data: {
            productId: item.productId!,
            artistId: artist.id,
            position: 0,
          },
        });
        await prisma.pool.update({
          where: { id: fixture.poolId },
          data: { merchantId: merchant.id },
        });
        for (const [kind, entity] of [
          ["artist", artist],
          ["merchant", merchant],
        ] as const) {
          const options = (
            await request<{ id: string; label: string }[]>(
              `/admin/home-ads/targets?kind=${kind}&q=${encodeURIComponent(prefix)}`,
            )
          ).body;
          assert.ok(
            options.some(
              (o) => o.id === entity.id && o.label === entity.displayName,
            ),
          );
          const row = await update(
            await create({ targetKind: kind, targetId: entity.id }),
            { status: "live" },
          );
          assert.ok((await feed()).items.some((a) => a.id === row.id));
          if (kind === "artist")
            await prisma.artist.update({
              where: { id: entity.id },
              data: { status: "archived" },
            });
          else
            await prisma.merchant.update({
              where: { id: entity.id },
              data: { status: "archived" },
            });
          assert.equal(
            (await feed()).items.some((a) => a.id === row.id),
            false,
          );
        }
      },
    );
    await t.test("并发编辑只有一个版本获胜，重试不重复修订或审计", async () => {
      const row = await create();
      const before = await prisma.adminAuditLog.count({
        where: { targetId: row.id },
      });
      const bodies = [
        updateInput(row, { title: prefix + "并发甲" }),
        updateInput(row, { title: prefix + "并发乙" }),
      ];
      const replies = await Promise.all(
        bodies.map((body) =>
          fetch(base + `/admin/home-ads/${row.id}`, {
            ...write(body),
            headers: {
              origin,
              cookie: owner,
              "content-type": "application/json",
            },
          }),
        ),
      );
      assert.deepEqual(replies.map((r) => r.status).sort(), [200, 409]);
      const winner = (await replies
        .find((r) => r.status === 200)!
        .json()) as HomeAdView;
      const body = bodies.find((b) => b.title === winner.title)!;
      const replay = (
        await request(`/admin/home-ads/${row.id}`, 200, write(body))
      ).body;
      assert.equal(replay.revision, 2);
      assert.equal(
        await prisma.adminAuditLog.count({ where: { targetId: row.id } }),
        before + 1,
      );
      const newer = await update(winner, { subtitle: "第三次变更" });
      assert.equal(newer.revision, 3);
      await request(`/admin/home-ads/${row.id}`, 409, write(body));
    });
    await t.test("审计写入失败时创建和编辑均整笔回滚", async () => {
      const service = app.get(HomeAdsService);
      const id = randomUUID();
      adIds.add(id);
      await assert.rejects(service.create({ ...seed, id }, "missing-admin"));
      assert.equal(
        await prisma.homeAdvertisement.findUnique({ where: { id } }),
        null,
      );
      const before = await prisma.homeAdvertisement.findUniqueOrThrow({
        where: { id: main.id },
      });
      await assert.rejects(
        service.update(
          main.id,
          updateInput(main, { title: "不应保存" }),
          "missing-admin",
        ),
      );
      assert.deepEqual(
        await prisma.homeAdvertisement.findUnique({ where: { id: main.id } }),
        before,
      );
    });
    await t.test("广告位和状态筛选、稳定分页及排序上限", async () => {
      const ids: string[] = [];
      for (let i = 0; i < 3; i++)
        ids.push(
          (await create({ title: prefix + "分页", placement: "promo_right" }))
            .id,
        );
      await prisma.homeAdvertisement.updateMany({
        where: { id: { in: ids } },
        data: { createdAt: new Date("2026-01-01T00:00:00Z") },
      });
      const first = (
        await request<HomeAdPage>(
          `/admin/home-ads?q=${encodeURIComponent(prefix + "分页")}&placement=promo_right&status=draft&pageSize=2`,
        )
      ).body;
      const second = (
        await request<HomeAdPage>(
          `/admin/home-ads?q=${encodeURIComponent(prefix + "分页")}&placement=promo_right&status=draft&pageSize=2&page=2`,
        )
      ).body;
      assert.equal(first.total, 3);
      assert.deepEqual(
        [...first.items, ...second.items].map((r) => r.id),
        [...ids].sort(),
      );
      const input = Array.from({ length: 11 }, (_, i) => ({
        ...seed,
        id: randomUUID(),
        title: `${prefix}排序${i}`,
        placement: "promo_full" as const,
        sortOrder: 10 - i,
        status: "live" as const,
      }));
      // Bad targets must not consume the first ten visible positions.
      const invalid = Array.from({ length: 101 }, () => ({
        ...seed,
        id: randomUUID(),
        placement: "promo_full" as const,
        status: "live" as const,
        targetKind: "pool" as const,
        targetId: "missing",
        sortOrder: 0,
      }));
      for (const row of [...input, ...invalid]) adIds.add(row.id);
      await prisma.homeAdvertisement.createMany({
        data: [...input, ...invalid],
      });
      const shown = (await feed()).items.filter(
        (a) => a.placement === "promo_full",
      );
      assert.equal(shown.length, 10);
      assert.deepEqual(
        shown.map((a) => a.sortOrder),
        [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
      );
    });
    await t.test("下架、空广告列表和读取均不修改业务数据", async () => {
      const wallet = await prisma.wallet.findUnique({
        where: { userId: fixture.userId },
      });
      main = await update(main, { status: "archived" });
      assert.equal(
        (await feed()).items.some((a) => a.id === main.id),
        false,
      );
      await prisma.homeAdvertisement.updateMany({
        where: { id: { in: [...adIds] } },
        data: { status: "archived" },
      });
      assert.deepEqual((await feed()).items, []);
      assert.deepEqual(
        await prisma.wallet.findUnique({ where: { userId: fixture.userId } }),
        wallet,
      );
    });
    await t.test("后台账号停用后，旧会话立即失去发布权限", async () => {
      await prisma.adminAccount.update({
        where: { id: admins.owner.id },
        data: { disabledAt: new Date() },
      });
      await request(
        `/admin/home-ads/${main.id}`,
        401,
        write(updateInput(main, { status: "live" })),
      );
    });
  },
);
