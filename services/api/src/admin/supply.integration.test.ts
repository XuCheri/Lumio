import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient } from "@prisma/client";
import {
  ArtistProfileView,
  MerchantProfileView,
  type SupplyProfilePage,
  type SupplyProfileView,
} from "@lumio/shared";
import { configureHttp } from "../http";
import {
  ADMIN_TEST_PASSWORD,
  createAdminFixture,
} from "../testing/admin-fixture";
import { createGachaFixture } from "../testing/gacha-fixture";
import { postgresIntegrationEnabled } from "../testing/postgres";

test(
  "PostgreSQL + HTTP: 商家与画师独立建档、并发保护和审计",
  { skip: !postgresIntegrationEnabled() },
  async (t) => {
    const { AppModule } = await import("../app.module");
    const app = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    const prisma = new PrismaClient();
    let accounts: Awaited<ReturnType<typeof createAdminFixture>> | undefined;
    let old: Awaited<ReturnType<typeof createGachaFixture>> | undefined;
    t.after(async () => {
      try {
        await app.close();
        await accounts?.cleanup();
        await old?.cleanup();
      } finally {
        await prisma.$disconnect();
      }
    });
    accounts = await createAdminFixture(prisma);
    old = await createGachaFixture(prisma);
    configureHttp(app);
    await app.listen(0, "127.0.0.1");
    const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api`;
    const origin = "http://127.0.0.1:3002";
    let owner = "";
    let viewer = "";
    const request = async (
      path: string,
      status = 200,
      init: RequestInit = {},
    ) => {
      const response = await fetch(`${base}/admin${path}`, {
        ...init,
        headers: { cookie: owner, ...init.headers },
      });
      const body = (await response.json()) as SupplyProfilePage &
        SupplyProfileView;
      assert.equal(
        response.status,
        status,
        `${init.method ?? "GET"} ${path}: ${JSON.stringify(body)}`,
      );
      return { response, body };
    };
    const write = (
      body: object,
      method = "POST",
      headers: Record<string, string> = {},
    ): RequestInit => ({
      method,
      body: JSON.stringify(body),
      headers: { "content-type": "application/json", origin, ...headers },
    });
    const prefix = `资料回归-${randomUUID()}`;
    const m1 = {
      id: randomUUID(),
      displayName: `${prefix}-商家甲`,
      bio: "独立商家",
      status: "active",
      kind: "self_operated",
    };
    const m2 = {
      ...m1,
      id: randomUUID(),
      displayName: `${prefix}-商家乙`,
      kind: "third_party",
    };
    const a1 = {
      id: randomUUID(),
      displayName: `${prefix}-画师甲`,
      bio: "独立画师",
      status: "active",
    };
    const a2 = {
      ...a1,
      id: randomUUID(),
      displayName: `${prefix}-画师乙`,
      status: "archived",
    };
    const fields = ({ id, ...rest }: typeof a1) => rest;

    await t.test("匿名和普通用户不能建档；只有后台会话可进入", async () => {
      const jwt = app.get(JwtService).sign({ sub: old!.userId, typ: "access" });
      for (const path of ["/merchants", "/artists"]) {
        await request(path, 401);
        await request(path, 401, {
          headers: { authorization: `Bearer ${jwt}` },
        });
        await request(path, 401, write(a1));
      }
      for (const role of ["owner", "viewer"] as const) {
        const { response } = await request(
          "/auth/login",
          200,
          write(
            {
              username: accounts![role].username,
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
      await request(
        "/merchants",
        403,
        write(m1, "POST", { origin: "https://evil.example" }),
      );
      await request("/artists", 403, write(a1, "POST", { origin: "" }));
      await request("/artists", 403, write(a1, "POST", { cookie: viewer }));
    });
    await t.test(
      "两商家、两画师持久化；同 ID 并发重试只建一份、只记一次审计",
      async () => {
        for (const input of [m1, m2])
          MerchantProfileView.parse(
            (await request("/merchants", 201, write(input))).body,
          );
        const [one, two] = await Promise.all([
          request("/artists", 201, write(a1)),
          request("/artists", 201, write(a1)),
        ]);
        assert.deepEqual(one.body, two.body);
        ArtistProfileView.parse(one.body);
        await request("/artists", 201, write(a2));
        assert.equal(
          await prisma.merchant.count({
            where: { id: { in: [m1.id, m2.id] } },
          }),
          2,
        );
        assert.equal(
          await prisma.artist.count({ where: { id: { in: [a1.id, a2.id] } } }),
          2,
        );
        assert.equal(
          await prisma.adminAuditLog.count({
            where: { action: "artist.create", targetId: a1.id },
          }),
          1,
        );
        await request(
          "/artists",
          409,
          write({ ...a1, displayName: "同 ID 的不同内容" }),
        );
      },
    );
    await t.test(
      "字段校验拒绝权限、旧 Creator 注入及非法分页，不污染数据库",
      async () => {
        for (const invalid of [
          { role: "owner" },
          { creatorId: "legacy-creator-must-not-be-injected" },
          { kind: "third_party" },
          { bio: null },
          { displayName: "  " },
          { displayName: "字".repeat(81) },
          { status: "live" },
        ])
          await request(
            "/artists",
            400,
            write({ ...a1, id: randomUUID(), ...invalid }),
          );
        await request("/merchants", 400, write(a1));
        for (const query of [
          "page=0",
          "page=1.5",
          "pageSize=101",
          "status=live",
          "role=owner",
          "q=a&q=b",
        ])
          await request(`/artists?${query}`, 400);
        await request(
          `/artists/${a1.id}`,
          400,
          write({ ...fields(a1), revision: 2147483647 }, "PUT"),
        );
      },
    );
    await t.test(
      "只读员可按名称、状态和页码查询；类型隔离且详情不缓存",
      async () => {
        const q = encodeURIComponent(prefix);
        const { response, body } = await request(
          `/artists?q=${q}&pageSize=1`,
          200,
          { headers: { cookie: viewer } },
        );
        assert.equal(response.headers.get("cache-control"), "no-store");
        assert.equal(body.total, 2);
        assert.equal(body.items.length, 1);
        const second = (await request(`/artists?q=${q}&pageSize=1&page=2`))
          .body;
        assert.notEqual(body.items[0]!.id, second.items[0]!.id);
        const archived = (await request(`/artists?q=${q}&status=archived`))
          .body;
        assert.equal(archived.total, 1);
        assert.equal(archived.items[0]!.id, a2.id);
        assert.equal((await request(`/merchants?q=${q}`)).body.total, 2);
        assert.equal(
          (await request(`/artists?q=${q}&page=99`)).body.items.length,
          0,
        );
        await request(`/merchants/${a1.id}`, 404);
        await request(`/artists/${randomUUID()}`, 404);
        await request("/artists/not-a-uuid", 400);
        await request(
          `/artists/${a1.id}`,
          403,
          write({ ...fields(a1), revision: 1 }, "PUT", { cookie: viewer }),
        );
      },
    );
    await t.test(
      "并发编辑只有一方成功；旧版本不能覆盖，审计保留前后资料",
      async () => {
        const edit = (name: string) =>
          fetch(`${base}/admin/merchants/${m1.id}`, {
            ...write({ ...fields(m1), displayName: name, revision: 1 }, "PUT"),
            headers: {
              "content-type": "application/json",
              origin,
              cookie: owner,
            },
          });
        const responses = await Promise.all([
          edit("先保存的商家甲"),
          edit("另一编辑商家甲"),
        ]);
        assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
        const bodies = await Promise.all(responses.map((r) => r.json()));
        const winner = MerchantProfileView.parse(
          bodies[responses.findIndex((r) => r.status === 200)],
        );
        assert.equal(winner.revision, 2);
        await request(
          `/merchants/${m1.id}`,
          409,
          write({ ...fields(m1), revision: 1 }, "PUT"),
        );
        const logs = await prisma.adminAuditLog.findMany({
          where: { targetId: m1.id, action: "merchant.update" },
        });
        assert.equal(logs.length, 1);
        assert.equal(logs[0]!.actorId, accounts!.owner.id);
        const detail = logs[0]!.details as {
          before: { displayName: string; revision: number };
          after: { displayName: string; revision: number };
        };
        assert.equal(detail.before.displayName, m1.displayName);
        assert.equal(detail.before.revision, 1);
        assert.equal(detail.after.displayName, winner.displayName);
        assert.equal(detail.after.revision, 2);
        const archived = (
          await request(
            `/merchants/${m1.id}`,
            200,
            write({ ...fields(m1), status: "archived", revision: 2 }, "PUT"),
          )
        ).body;
        assert.equal(archived.revision, 3);
        assert.equal(archived.status, "archived");
      },
    );
    await t.test("审计写入失败时资料更新同事务回滚，恢复后可重试", async () => {
      const trigger = `supply_fail_${randomUUID().replaceAll("-", "")}`;
      await prisma.$executeRawUnsafe(
        `CREATE FUNCTION "${trigger}"() RETURNS trigger AS $$ BEGIN IF NEW."targetId" = '${a1.id}' AND NEW.action = 'artist.update' THEN RAISE EXCEPTION 'test audit failure'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql`,
      );
      await prisma.$executeRawUnsafe(
        `CREATE TRIGGER "${trigger}" BEFORE INSERT ON "AdminAuditLog" FOR EACH ROW EXECUTE FUNCTION "${trigger}"()`,
      );
      try {
        await request(
          `/artists/${a1.id}`,
          500,
          write({ ...fields(a1), bio: "未能提交的简介", revision: 1 }, "PUT"),
        );
        const unchanged = await prisma.artist.findUniqueOrThrow({
          where: { id: a1.id },
        });
        assert.equal(unchanged.revision, 1);
        assert.equal(unchanged.bio, a1.bio);
      } finally {
        await prisma.$executeRawUnsafe(
          `DROP TRIGGER "${trigger}" ON "AdminAuditLog"`,
        );
        await prisma.$executeRawUnsafe(`DROP FUNCTION "${trigger}"()`);
      }
      const updated = (
        await request(
          `/artists/${a1.id}`,
          200,
          write({ ...fields(a1), bio: "保存成功", revision: 1 }, "PUT"),
        )
      ).body;
      assert.equal(updated.revision, 2);
      assert.equal(updated.bio, "保存成功");
    });
    await t.test(
      "资料归档不影响旧奖池抽取及历史资产；后台降权即刻拒绝写入",
      async () => {
        const catalog = await fetch(`${base}/catalog/pools/${old!.poolId}`);
        assert.equal(catalog.status, 200);
        await old!.service.draw(old!.userId, {
          poolId: old!.poolId,
          poolVersionId: old!.versionId,
          mode: "single",
          idempotencyKey: "supply-compat",
        });
        assert.equal(
          await prisma.entitlement.count({ where: { userId: old!.userId } }),
          1,
        );
        await prisma.adminAccount.update({
          where: { id: accounts!.owner.id },
          data: { role: "viewer" },
        });
        await request(
          `/artists/${a1.id}`,
          403,
          write({ ...fields(a1), revision: 2 }, "PUT"),
        );
        await request(`/artists/${a1.id}`);
      },
    );
  },
);
