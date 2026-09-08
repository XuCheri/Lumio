import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient } from "@prisma/client";
import { CooperationView, type CooperationPage } from "@lumio/shared";
import { configureHttp } from "../http";
import {
  ADMIN_TEST_PASSWORD,
  createAdminFixture,
} from "../testing/admin-fixture";
import { postgresIntegrationEnabled } from "../testing/postgres";

test(
  "PostgreSQL + HTTP: 多商家合作关联、解除恢复、重试与审计回滚",
  { skip: !postgresIntegrationEnabled() },
  async (t) => {
    const { AppModule } = await import("../app.module");
    const app = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    const prisma = new PrismaClient();
    let accounts: Awaited<ReturnType<typeof createAdminFixture>> | undefined;
    t.after(async () => {
      try {
        await app.close();
        await accounts?.cleanup();
      } finally {
        await prisma.$disconnect();
      }
    });
    accounts = await createAdminFixture(prisma);
    configureHttp(app);
    await app.listen(0, "127.0.0.1");
    const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api/admin`;
    const origin = "http://127.0.0.1:3002";
    let owner = "";
    let viewer = "";
    const request = async (
      path: string,
      expected = 200,
      init: RequestInit = {},
    ) => {
      const response = await fetch(`${base}${path}`, {
        ...init,
        headers: { cookie: owner, ...init.headers },
      });
      const body = (await response.json()) as CooperationPage &
        CooperationView & { relation: unknown };
      assert.equal(
        response.status,
        expected,
        `${init.method ?? "GET"} ${path}: ${JSON.stringify(body)}`,
      );
      if (expected === 200)
        assert.equal(response.headers.get("cache-control"), "no-store");
      return { response, body };
    };
    const write = (
      body: object,
      method = "PUT",
      headers: Record<string, string> = {},
    ): RequestInit => ({
      method,
      body: JSON.stringify(body),
      headers: { "content-type": "application/json", origin, ...headers },
    });
    const merchants = [randomUUID(), randomUUID(), randomUUID()];
    const artists = [randomUUID(), randomUUID(), randomUUID()];
    const prefix = `合作回归-${randomUUID().slice(0, 8)}`;
    const pair = (m = 0, a = 0) =>
      `/merchants/${merchants[m]}/artists/${artists[a]}`;
    const set = async (
      m: number,
      a: number,
      status: "linked" | "unlinked",
      revision: number,
      expected = 200,
    ) => {
      const { body } = await request(
        pair(m, a),
        expected,
        write({ status, revision }),
      );
      return expected === 200 ? CooperationView.parse(body) : body;
    };

    const read = async (m = 0, a = 0) =>
      CooperationView.parse((await request(pair(m, a))).body.relation);

    await t.test(
      "只有平台会话可读取，owner 可维护，viewer 和错误来源拒绝写入",
      async () => {
        for (const path of [
          pair(),
          `/merchants/${merchants[0]}/artists`,
          `/artists/${artists[0]}/merchants`,
        ]) {
          await request(path, 401);
          await request(path, 401, {
            headers: {
              authorization: `Bearer ${app.get(JwtService).sign({ sub: randomUUID(), typ: "access" })}`,
            },
          });
        }
        await request(pair(), 401, write({ status: "linked", revision: 0 }));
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
        for (const headers of [
          { cookie: viewer },
          { origin: "" },
          { origin: "https://evil.example" },
        ] as Record<string, string>[])
          await request(
            pair(),
            403,
            write({ status: "linked", revision: 0 }, "PUT", headers),
          );
        for (const [kind, ids] of [
          ["merchants", merchants],
          ["artists", artists],
        ] as const)
          for (const [index, id] of ids.entries())
            await request(
              `/${kind}`,
              201,
              write(
                {
                  id,
                  displayName: `${prefix}-${kind}-${index}`,
                  bio: "合作资料",
                  status: index === 2 ? "archived" : "active",
                  ...(kind === "merchants" ? { kind: "third_party" } : {}),
                },
                "POST",
              ),
            );
      },
    );
    await t.test(
      "同一画师关联两家商家、同一商家关联两位画师；并发重试仅一行一次审计",
      async () => {
        assert.equal((await request(pair())).body.relation, null);
        const [one, two] = await Promise.all([
          set(0, 0, "linked", 0),
          set(0, 0, "linked", 0),
        ]);
        assert.deepEqual(one, two);
        assert.equal(one.revision, 1);
        await set(1, 0, "linked", 0);
        await set(0, 1, "linked", 0);
        assert.equal(
          await prisma.merchantArtist.count({
            where: { artistId: artists[0] },
          }),
          2,
        );
        assert.equal(
          await prisma.merchantArtist.count({
            where: { merchantId: merchants[0] },
          }),
          2,
        );
        assert.equal(
          await prisma.adminAuditLog.count({
            where: { targetId: one.id, action: "cooperation.linked" },
          }),
          1,
        );
        assert.equal((await read()).id, one.id);
      },
    );
    await t.test(
      "双向列表支持搜索分页，viewer 只读；返回关联主体和资料归档状态",
      async () => {
        const first = (
          await request(`/artists/${artists[0]}/merchants?pageSize=1`, 200, {
            headers: { cookie: viewer },
          })
        ).body as CooperationPage;
        const second = (
          await request(`/artists/${artists[0]}/merchants?pageSize=1&page=2`)
        ).body as CooperationPage;
        assert.equal(first.total, 2);
        assert.equal(first.items.length, 1);
        assert.notEqual(first.items[0]!.id, second.items[0]!.id);
        const byName = (
          await request(
            `/merchants/${merchants[0]}/artists?q=${prefix}-artists-1&status=linked`,
          )
        ).body as CooperationPage;
        assert.equal(byName.total, 1);
        assert.equal(byName.items[0]!.artistId, artists[1]);
        assert.equal(byName.items[0]!.merchantId, merchants[0]);
        assert.equal(byName.items[0]!.artist.status, "active");
        assert.equal(
          (await request(`/merchants/${merchants[0]}/artists?status=unlinked`))
            .body.total,
          0,
        );
        assert.equal(
          (await request(`/merchants/${merchants[0]}/artists?page=99`)).body
            .items.length,
          0,
        );
      },
    );
    await t.test(
      "拒绝非法参数、额外字段、未知或错位主体，不允许关联已归档资料",
      async () => {
        for (const invalid of [
          { status: "signed" },
          { revision: "0" },
          { revision: -1 },
          { revision: 0.5 },
          { revision: null },
          { revision: 2147483647 },
          { artistId: artists[1] },
          { role: "owner" },
          { exclusive: true },
        ])
          await request(
            pair(),
            400,
            write({ status: "linked", revision: 0, ...invalid }),
          );
        await request(
          pair(1, 1),
          400,
          write({ status: "unlinked", revision: 0 }),
        );
        for (const query of [
          "page=0",
          "pageSize=101",
          "status=active",
          "q=a&q=b",
          "role=owner",
        ])
          await request(`/merchants/${merchants[0]}/artists?${query}`, 400);
        await request(`/merchants/${randomUUID()}/artists`, 404);
        await request(`/merchants/${artists[0]}/artists/${merchants[0]}`, 404);
        await request(`/merchants/invalid/artists/${artists[0]}`, 400);
        await request(
          `/merchants/${randomUUID()}/artists/${artists[0]}`,
          404,
          write({ status: "linked", revision: 0 }),
        );
        await set(2, 0, "linked", 0, 409);
        await set(0, 2, "linked", 0, 409);
        assert.equal(
          await prisma.merchantArtist.count({
            where: { merchantId: merchants[2] },
          }),
          0,
        );
      },
    );
    await t.test(
      "解除仅影响指定双方；重试不重复审计，恢复后旧请求不能再次改变关系",
      async () => {
        const [one, two] = await Promise.all([
          set(0, 0, "unlinked", 1),
          set(0, 0, "unlinked", 1),
        ]);
        assert.deepEqual(one, two);
        assert.equal(one.revision, 2);
        assert.equal((await read(1, 0)).status, "linked");
        assert.equal(
          (await request(`/artists/${artists[0]}/merchants?status=linked`)).body
            .total,
          1,
        );
        assert.equal(
          await prisma.adminAuditLog.count({
            where: { targetId: one.id, action: "cooperation.unlinked" },
          }),
          1,
        );
        const restored = await set(0, 0, "linked", 2);
        assert.equal(restored.id, one.id);
        assert.equal(restored.revision, 3);
        await set(0, 0, "unlinked", 1, 409);
        await set(0, 0, "linked", 0, 409);
        assert.equal((await read()).status, "linked");
        const audits = await prisma.adminAuditLog.findMany({
          where: { targetId: one.id },
          orderBy: { createdAt: "asc" },
        });
        assert.equal(audits.length, 3);
        const detail = audits[1]!.details as {
          before: { status: string; revision: number };
          after: { status: string; revision: number };
        };
        assert.equal(detail.before.status, "linked");
        assert.equal(detail.after.status, "unlinked");
        assert.equal(detail.before.revision, 1);
        assert.equal(detail.after.revision, 2);
      },
    );
    await t.test(
      "资料归档保留关系和审计；可解除，但恢复必须先恢复双方资料",
      async () => {
        await request(
          `/artists/${artists[0]}`,
          200,
          write({
            displayName: `${prefix}-artists-0`,
            bio: "已归档",
            status: "archived",
            revision: 1,
          }),
        );
        const list = (await request(`/merchants/${merchants[0]}/artists`))
          .body as CooperationPage;
        assert.equal(
          list.items.find((item) => item.artistId === artists[0])!.artist
            .status,
          "archived",
        );
        await set(0, 0, "unlinked", 3);
        await set(0, 0, "linked", 4, 409);
        await request(
          `/artists/${artists[0]}`,
          200,
          write({
            displayName: `${prefix}-artists-0`,
            bio: "恢复资料",
            status: "active",
            revision: 2,
          }),
        );
        assert.equal((await set(0, 0, "linked", 4)).revision, 5);
        assert.equal((await read(1, 0)).status, "linked");
      },
    );
    await t.test(
      "资料归档与新增关联竞争时，关联等待归档事务后重新校验",
      async () => {
        let pending: Promise<Response> | undefined;
        try {
          await prisma.$transaction(async (tx) => {
            await tx.merchant.update({
              where: { id: merchants[1] },
              data: { status: "archived", revision: { increment: 1 } },
            });
            pending = fetch(`${base}${pair(1, 1)}`, {
              ...write({ status: "linked", revision: 0 }),
              headers: {
                "content-type": "application/json",
                origin,
                cookie: owner,
              },
            });
            const deadline = Date.now() + 3000;
            while (Date.now() < deadline) {
              const waiting = await prisma.$queryRaw<{ count: bigint }[]>`
              SELECT count(*) FROM pg_stat_activity
              WHERE datname = current_database() AND wait_event_type = 'Lock'
              AND query LIKE 'SELECT id FROM "Merchant"%'
            `;
              if (Number(waiting[0]!.count) > 0) return;
              await new Promise((resolve) => setTimeout(resolve, 20));
            }
            throw new Error("关联请求未等待正在归档的商家事务");
          });
        } finally {
          if (pending) {
            const response = await pending;
            assert.equal(response.status, 409, await response.text());
          }
        }
        assert.equal((await request(pair(1, 1))).body.relation, null);
        await request(
          `/merchants/${merchants[1]}`,
          200,
          write({
            displayName: `${prefix}-merchants-1`,
            bio: "恢复商家",
            status: "active",
            kind: "third_party",
            revision: 2,
          }),
        );
      },
    );
    await t.test(
      "审计故障同时回滚新增与解除；恢复后可用原版本重试",
      async () => {
        const trigger = `cooperation_fail_${randomUUID().replaceAll("-", "")}`;
        await prisma.$executeRawUnsafe(
          `CREATE FUNCTION "${trigger}"() RETURNS trigger AS $$ BEGIN IF NEW."actorId" = '${accounts!.owner.id}' AND NEW.action LIKE 'cooperation.%' THEN RAISE EXCEPTION 'test audit failure'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql`,
        );
        await prisma.$executeRawUnsafe(
          `CREATE TRIGGER "${trigger}" BEFORE INSERT ON "AdminAuditLog" FOR EACH ROW EXECUTE FUNCTION "${trigger}"()`,
        );
        try {
          await set(1, 1, "linked", 0, 500);
          await set(1, 0, "unlinked", 1, 500);
          assert.equal((await request(pair(1, 1))).body.relation, null);
          const unchanged = await read(1, 0);
          assert.equal(unchanged.status, "linked");
          assert.equal(unchanged.revision, 1);
        } finally {
          await prisma.$executeRawUnsafe(
            `DROP TRIGGER "${trigger}" ON "AdminAuditLog"`,
          );
          await prisma.$executeRawUnsafe(`DROP FUNCTION "${trigger}"()`);
        }
        assert.equal((await set(1, 1, "linked", 0)).revision, 1);
        assert.equal((await set(1, 0, "unlinked", 1)).revision, 2);
      },
    );
    await t.test(
      "有效会话实时降权后不能维护，仍可查询；外键保留双方资料",
      async () => {
        await assert.rejects(
          prisma.merchant.delete({ where: { id: merchants[0] } }),
          (error: unknown) => (error as { code?: string }).code === "P2003",
        );
        await prisma.adminAccount.update({
          where: { id: accounts!.owner.id },
          data: { role: "viewer" },
        });
        await request(pair(), 403, write({ status: "unlinked", revision: 5 }));
        await request(pair());
        assert.equal((await read()).revision, 5);
      },
    );
  },
);
