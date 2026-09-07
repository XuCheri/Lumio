import "reflect-metadata";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient } from "@prisma/client";
import { AdminAccountView, AdminDashboard, AdminProfile } from "@lumio/shared";
import { configureHttp } from "../http";
import {
  createAdminFixture,
  ADMIN_TEST_PASSWORD,
} from "../testing/admin-fixture";
import { createGachaFixture } from "../testing/gacha-fixture";
import { postgresIntegrationEnabled } from "../testing/postgres";
import { ADMIN_COOKIE, AdminService, hashAdminToken } from "./admin.service";

test(
  "PostgreSQL + HTTP: 后台身份、角色和会话安全",
  { skip: !postgresIntegrationEnabled() },
  async (t) => {
    const { AppModule } = await import("../app.module");
    const app = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    const prisma = new PrismaClient();
    let accounts: Awaited<ReturnType<typeof createAdminFixture>> | undefined;
    let fixture: Awaited<ReturnType<typeof createGachaFixture>> | undefined;
    t.after(async () => {
      try {
        await app.close();
        await accounts?.cleanup();
        await fixture?.cleanup();
      } finally {
        await prisma.$disconnect();
      }
    });
    accounts = await createAdminFixture(prisma);
    fixture = await createGachaFixture(prisma);
    configureHttp(app);
    await app.listen(0, "127.0.0.1");
    const url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api/admin`;
    const origin = "http://127.0.0.1:3002";
    const request = async (
      path: string,
      status = 200,
      options: RequestInit = {},
    ) => {
      const response = await fetch(`${url}${path}`, options);
      assert.equal(
        response.status,
        status,
        `${options.method ?? "GET"} ${path}`,
      );
      return response;
    };
    const login = (
      username: string,
      password = ADMIN_TEST_PASSWORD,
      requestOrigin: string | null = origin,
    ): RequestInit => ({
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(requestOrigin ? { origin: requestOrigin } : {}),
      },
      body: JSON.stringify({ username, password }),
    });
    let ownerCookie = "";
    let viewerCookie = "";

    await t.test("匿名及普通买家 JWT 均不能访问后台", async () => {
      const token = app
        .get(JwtService)
        .sign({ sub: fixture!.userId, typ: "access" });
      for (const path of ["/auth/me", "/dashboard", "/accounts"]) {
        await request(path, 401);
        await request(path, 401, {
          headers: { authorization: `Bearer ${token}` },
        });
      }
    });
    await t.test("缺失或外站 Origin 被拒绝，错误密码没有会话", async () => {
      await request(
        "/auth/login",
        403,
        login(accounts!.owner.username, ADMIN_TEST_PASSWORD, null),
      );
      await request(
        "/auth/login",
        403,
        login(
          accounts!.owner.username,
          ADMIN_TEST_PASSWORD,
          "https://evil.example",
        ),
      );
      const denied = await request(
        "/auth/login",
        401,
        login(accounts!.owner.username, "WrongPassword2026!"),
      );
      assert.equal(denied.headers.get("set-cookie"), null);
      assert.equal(
        await prisma.adminSession.count({
          where: { accountId: accounts!.owner.id },
        }),
        0,
      );
    });
    await t.test(
      "真实登录仅返回资料；Cookie 为 HttpOnly，数据库仅存哈希",
      async () => {
        const response = await request(
          "/auth/login",
          200,
          login(accounts!.owner.username),
        );
        const body = await response.json();
        assert.deepEqual(Object.keys(body as object).sort(), [
          "displayName",
          "id",
          "role",
          "username",
        ]);
        assert.equal(AdminProfile.parse(body).role, "owner");
        const header = response.headers.get("set-cookie")!;
        assert.match(header, /HttpOnly/i);
        assert.match(header, /SameSite=Strict/i);
        assert.match(header, /Path=\/api\/admin/);
        ownerCookie = header.split(";")[0]!;
        const raw = ownerCookie.slice(ADMIN_COOKIE.length + 1);
        const stored = await prisma.adminSession.findFirstOrThrow({
          where: { accountId: accounts!.owner.id },
        });
        assert.notEqual(stored.tokenHash, raw);
        assert.equal(stored.tokenHash, hashAdminToken(raw));
        await request("/auth/me", 200, { headers: { cookie: ownerCookie } });
        await request("/auth/me", 401, {
          headers: { cookie: `${ownerCookie}; ${ownerCookie}` },
        });
        assert.ok(
          await prisma.adminAuditLog.count({
            where: { actorId: accounts!.owner.id, action: "auth.login" },
          }),
        );
      },
    );
    await t.test(
      "看板读取真实数据；所有者可查看经过脱敏的账号列表",
      async () => {
        const headers = { cookie: ownerCookie };
        const before = AdminDashboard.parse(
          await (await request("/dashboard", 200, { headers })).json(),
        );
        await fixture!.service.draw(fixture!.userId, {
          poolId: fixture!.poolId,
          poolVersionId: fixture!.versionId,
          mode: "single",
          idempotencyKey: "admin-dashboard-draw",
        });
        const after = AdminDashboard.parse(
          await (await request("/dashboard", 200, { headers })).json(),
        );
        assert.equal(
          after.totalUsers,
          await prisma.user.count({ where: { deletedAt: null } }),
        );
        assert.ok(after.activePools >= 1);
        assert.equal(after.todayDraws, before.todayDraws + 1);
        assert.equal(after.totalEntitlements, before.totalEntitlements + 1);
        const list = (await (
          await request("/accounts", 200, { headers })
        ).json()) as unknown[];
        for (const entry of list) {
          assert.deepEqual(Object.keys(entry as object).sort(), [
            "disabledAt",
            "displayName",
            "id",
            "role",
            "username",
          ]);
          AdminAccountView.parse(entry);
        }
        await assert.rejects(
          app
            .get(AdminService)
            .bootstrapOwner(
              { username: "another-owner", password: ADMIN_TEST_PASSWORD },
              "额外所有者",
            ),
          /已初始化/,
        );
      },
    );
    await t.test(
      "只读账号可读看板，不能读取后台账号；实时降权立即生效",
      async () => {
        const response = await request(
          "/auth/login",
          200,
          login(accounts!.viewer.username),
        );
        viewerCookie = response.headers.get("set-cookie")!.split(";")[0]!;
        await request("/dashboard", 200, { headers: { cookie: viewerCookie } });
        await request("/accounts", 403, { headers: { cookie: viewerCookie } });
        await prisma.adminAccount.update({
          where: { id: accounts!.owner.id },
          data: { role: "viewer" },
        });
        await request("/accounts", 403, { headers: { cookie: ownerCookie } });
        await prisma.adminAccount.update({
          where: { id: accounts!.owner.id },
          data: { role: "owner" },
        });
      },
    );
    await t.test(
      "过期和停用会话立即失效；退出幂等且旧 Cookie 不可重用",
      async () => {
        const tokenHash = hashAdminToken(
          viewerCookie.slice(ADMIN_COOKIE.length + 1),
        );
        await prisma.adminSession.update({
          where: { tokenHash },
          data: { expiresAt: new Date(0) },
        });
        await request("/auth/me", 401, { headers: { cookie: viewerCookie } });
        await prisma.adminAccount.update({
          where: { id: accounts!.owner.id },
          data: { disabledAt: new Date() },
        });
        await request("/dashboard", 401, { headers: { cookie: ownerCookie } });
        await prisma.adminAccount.update({
          where: { id: accounts!.owner.id },
          data: { disabledAt: null },
        });
        await request("/auth/logout", 403, {
          method: "POST",
          headers: { cookie: ownerCookie, origin: "https://evil.example" },
        });
        await request("/auth/me", 200, { headers: { cookie: ownerCookie } });
        for (let i = 0; i < 2; i++)
          await request("/auth/logout", 200, {
            method: "POST",
            headers: { cookie: ownerCookie, origin },
          });
        await request("/auth/me", 401, { headers: { cookie: ownerCookie } });
        assert.equal(
          await prisma.adminAuditLog.count({
            where: { actorId: accounts!.owner.id, action: "auth.logout" },
          }),
          1,
        );
      },
    );
  },
);
