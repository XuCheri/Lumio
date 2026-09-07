import "reflect-metadata";

import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import test from "node:test";

import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient } from "@prisma/client";

import { configureHttp } from "../http";
import { createGachaFixture } from "./gacha-fixture";
import { postgresIntegrationEnabled } from "./postgres";

type Session = {
  user: { id: string; nickname: string };
  accessToken: string;
  refreshToken: string;
};

test(
  "PostgreSQL + HTTP: 完整 App 的账号、目录、抽取与资产链路",
  {
    skip: !postgresIntegrationEnabled(),
  },
  async (t) => {
    // 在显式测试环境中加载完整根模块，保留实际守卫、限流、DTO 和模块依赖。
    const { AppModule } = await import("../app.module");
    const app = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    const prisma = new PrismaClient();
    const phone = `199${randomInt(10_000_000, 100_000_000)}`;
    const password = "LumioTest2026!";
    const userIds: string[] = [];
    let fixture: Awaited<ReturnType<typeof createGachaFixture>> | undefined;

    t.after(async () => {
      try {
        await app.close();
        if (fixture) await fixture.cleanup();
        await prisma.otpChallenge.deleteMany({ where: { phone } });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      } finally {
        await prisma.$disconnect();
      }
    });

    configureHttp(app);
    await app.listen(0, "127.0.0.1");
    const port = (app.getHttpServer().address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}/api`;
    const request = async <T = Record<string, unknown>>(
      path: string,
      options: {
        method?: string;
        token?: string;
        body?: unknown;
        status?: number;
      } = {},
    ): Promise<T> => {
      const response = await fetch(`${baseUrl}${path}`, {
        method: options.method ?? "GET",
        headers: {
          ...(options.body === undefined
            ? {}
            : { "content-type": "application/json" }),
          ...(options.token
            ? { authorization: `Bearer ${options.token}` }
            : {}),
        },
        body:
          options.body === undefined ? undefined : JSON.stringify(options.body),
      });
      assert.equal(
        response.status,
        options.status ?? 200,
        `${options.method ?? "GET"} ${path}`,
      );
      return response.json() as Promise<T>;
    };

    let session: Session;
    let otpCode: string;

    await t.test("真实健康检查和匿名访问门禁", async () => {
      const health = await request("/health");
      assert.equal(health.db, "up");
      for (const path of [
        "/auth/me",
        "/me/wallet",
        "/me/assets",
        "/me/entitlements",
      ]) {
        await request(path, { status: 401 });
      }
      await request("/auth/register", {
        method: "POST",
        status: 400,
        body: { phone: "bad", code: "bad", password, isCreator: true },
      });
    });

    await t.test("验证码注册持久化账号与钱包，验证码只可使用一次", async () => {
      const otp = await request<{ devCode: string }>("/auth/otp/send", {
        method: "POST",
        status: 201,
        body: { phone, scene: "register" },
      });
      assert.match(otp.devCode, /^\d{6}$/);
      otpCode = otp.devCode;
      const body = { phone, code: otpCode, password, nickname: "接口测试买家" };
      session = await request<Session>("/auth/register", {
        method: "POST",
        status: 201,
        body,
      });
      userIds.push(session.user.id);
      assert.equal(
        (
          await prisma.user.findUniqueOrThrow({
            where: { id: session.user.id },
          })
        ).phone,
        phone,
      );
      assert.equal(
        (
          await prisma.wallet.findUniqueOrThrow({
            where: { userId: session.user.id },
          })
        ).diamonds,
        0,
      );
      await request("/auth/register", { method: "POST", status: 401, body });
      assert.equal(await prisma.otpChallenge.count({ where: { phone } }), 0);
    });

    await t.test("密码登录和资料更新走实际 DTO，不能提升自身角色", async () => {
      await request("/auth/login", {
        method: "POST",
        status: 401,
        body: { phone, password: "WrongPass2026!" },
      });
      session = await request<Session>("/auth/login", {
        method: "POST",
        status: 201,
        body: { phone, password },
      });
      await request("/auth/me", {
        method: "PATCH",
        token: session.accessToken,
        status: 400,
        body: { nickname: "被拒绝", isCreator: true },
      });
      const updated = await request("/auth/me", {
        method: "PATCH",
        token: session.accessToken,
        body: { nickname: "更新后的买家" },
      });
      assert.equal(updated.nickname, "更新后的买家");
      const saved = await prisma.user.findUniqueOrThrow({
        where: { id: session.user.id },
      });
      assert.equal(saved.nickname, "更新后的买家");
      assert.equal(saved.isCreator, false);
    });

    await t.test("刷新重放撤销轮换后的会话，退出后刷新被拒绝", async () => {
      const rotated = await request<{ refreshToken: string }>("/auth/refresh", {
        method: "POST",
        status: 201,
        body: { refreshToken: session.refreshToken },
      });
      assert.notEqual(rotated.refreshToken, session.refreshToken);
      for (const refreshToken of [session.refreshToken, rotated.refreshToken]) {
        await request("/auth/refresh", {
          method: "POST",
          status: 401,
          body: { refreshToken },
        });
      }
      session = await request<Session>("/auth/login", {
        method: "POST",
        status: 201,
        body: { phone, password },
      });
      await request("/auth/logout", {
        method: "POST",
        status: 201,
        body: { refreshToken: session.refreshToken },
      });
      await request("/auth/refresh", {
        method: "POST",
        status: 401,
        body: { refreshToken: session.refreshToken },
      });
    });

    await t.test("账号注销去标识化，旧 access token 立即被拒绝", async () => {
      await request("/auth/account", {
        method: "DELETE",
        token: session.accessToken,
      });
      await request("/auth/me", { token: session.accessToken, status: 401 });
      const saved = await prisma.user.findUniqueOrThrow({
        where: { id: session.user.id },
      });
      assert.ok(saved.deletedAt);
      assert.equal(saved.phone, null);
      assert.equal(saved.passwordHash, null);
    });

    fixture = await createGachaFixture(prisma, { itemStocks: [3], rates: [1] });
    const ownerId = fixture.userId;
    const otherId = await fixture.createUser(0);
    const jwt = app.get(JwtService);
    const ownerToken = jwt.sign({ sub: ownerId, typ: "access" });
    const otherToken = jwt.sign({ sub: otherId, typ: "access" });
    const drawBody = {
      poolId: fixture.poolId,
      poolVersionId: fixture.versionId,
      mode: "single",
      idempotencyKey: `http_${randomUUID()}`,
    };
    let entitlementId: string;

    await t.test("目录读取真实奖池，非法抽取参数没有持久化副作用", async () => {
      const pool = await request(`/catalog/pools/${fixture!.poolId}`);
      assert.equal(pool.id, fixture!.poolId);
      await request("/gacha/draw", {
        method: "POST",
        status: 401,
        body: drawBody,
      });
      await request("/gacha/draw", {
        method: "POST",
        token: ownerToken,
        status: 400,
        body: { ...drawBody, userId: otherId, price: 0 },
      });
      assert.equal(
        await prisma.gachaDraw.count({ where: { userId: ownerId } }),
        0,
      );
      assert.equal(
        (await prisma.wallet.findUniqueOrThrow({ where: { userId: ownerId } }))
          .diamonds,
        1000,
      );
    });

    await t.test(
      "抽取重放只扣一次钱，钱包、库存、记录和资产保持一致",
      async () => {
        type Receipt = { draw: { id: string }; wallet: { diamonds: number } };
        const draw = () =>
          request<Receipt>("/gacha/draw", {
            method: "POST",
            token: ownerToken,
            status: 201,
            body: drawBody,
          });
        const first = await draw();
        const replay = await draw();
        assert.deepEqual(replay, first);
        assert.equal(first.wallet.diamonds, 990);
        await request("/gacha/draw", {
          method: "POST",
          token: ownerToken,
          status: 409,
          body: { ...drawBody, mode: "five" },
        });
        const assets = await request<unknown[]>("/me/assets", {
          token: ownerToken,
        });
        const entitlements = await request<
          Array<{ id: string; userId: string }>
        >("/me/entitlements", { token: ownerToken });
        assert.equal(assets.length, 1);
        assert.equal(entitlements.length, 1);
        assert.equal(entitlements[0]?.userId, ownerId);
        entitlementId = entitlements[0]!.id;
        assert.equal(
          await prisma.gachaDraw.count({ where: { userId: ownerId } }),
          1,
        );
        assert.equal(
          await prisma.gachaDrawResult.count({
            where: { draw: { userId: ownerId } },
          }),
          1,
        );
        assert.equal(
          (
            await prisma.poolItem.findFirstOrThrow({
              where: { versionId: fixture!.versionId },
            })
          ).remainingStock,
          2,
        );
        const ledger = await prisma.ledgerEntry.aggregate({
          where: { userId: ownerId },
          _sum: { diamonds: true },
        });
        assert.equal(ledger._sum.diamonds, first.wallet.diamonds);
      },
    );

    await t.test(
      "其他账号看不到资产，不能下载；余额不足不改变库存或权益",
      async () => {
        assert.deepEqual(
          await request("/me/assets", { token: otherToken }),
          [],
        );
        assert.deepEqual(
          await request("/me/entitlements", { token: otherToken }),
          [],
        );
        await request(`/me/entitlements/${entitlementId}/download`, {
          token: otherToken,
          status: 404,
        });
        await request("/gacha/draw", {
          method: "POST",
          token: otherToken,
          status: 403,
          body: { ...drawBody, idempotencyKey: `insufficient_${randomUUID()}` },
        });
        assert.equal(
          (
            await prisma.poolItem.findFirstOrThrow({
              where: { versionId: fixture!.versionId },
            })
          ).remainingStock,
          2,
        );
        assert.equal(
          await prisma.gachaDraw.count({ where: { userId: otherId } }),
          0,
        );
        assert.equal(
          await prisma.entitlement.count({ where: { userId: otherId } }),
          0,
        );
        assert.equal(
          await prisma.ledgerEntry.count({ where: { userId: otherId } }),
          0,
        );
      },
    );
  },
);
