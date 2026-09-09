import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { randomInt } from "node:crypto";
import type { AddressInfo } from "node:net";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcryptjs";
import { configureHttp } from "../http";
import { createProfileFixture } from "../testing/profile-fixture";
import { postgresIntegrationEnabled } from "../testing/postgres";

type Session = {
  user: { id: string; phone: string };
  accessToken: string;
  refreshToken: string;
};

test(
  "PostgreSQL + HTTP: 账号操作的业务校验不改变登录会话",
  { skip: !postgresIntegrationEnabled() },
  async (t) => {
    const { AppModule } = await import("../app.module");
    const app = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    const prisma = new PrismaClient();
    const accounts: Awaited<ReturnType<typeof createProfileFixture>>[] = [];
    const newPhone = `198${String(randomInt(100_000_000)).padStart(8, "0")}`;
    const phones = [newPhone];
    t.after(async () => {
      try {
        await app.close();
        await prisma.otpChallenge.deleteMany({
          where: { phone: { in: phones } },
        });
        for (const account of accounts) await account.cleanup();
      } finally {
        await prisma.$disconnect();
      }
    });
    const a = await createProfileFixture("账号操作甲");
    accounts.push(a);
    phones.push(a.user.phone!);
    const b = await createProfileFixture("账号操作乙");
    accounts.push(b);
    phones.push(b.user.phone!);
    configureHttp(app);
    await app.listen(0, "127.0.0.1");
    const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api`;
    const request = async <T = Record<string, unknown>>(
      path: string,
      status: number,
      body?: unknown,
      token?: string,
    ): Promise<T> => {
      const response = await fetch(base + path, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          "content-type": "application/json",
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      assert.equal(response.status, status, path);
      return response.json() as Promise<T>;
    };
    let session = await request<Session>("/auth/login", 201, {
      phone: a.user.phone,
      password: a.password,
    });
    const newPassword = "AccountNew2026!";
    const passwordBody = { oldPassword: a.password, newPassword };
    const originalHash = a.user.passwordHash;
    const sessionRows = () =>
      prisma.refreshSession.findMany({
        where: { userId: a.user.id },
        orderBy: { id: "asc" },
        select: { id: true, revokedAt: true, replacedById: true },
      });
    const assertIdentity = async (phone = a.user.phone!) => {
      const me = await request("/auth/me", 200, undefined, session.accessToken);
      assert.equal(me.id, a.user.id);
      assert.equal(me.phone, phone);
    };
    let newCode: string;

    await t.test(
      "匿名和过期 access token 仍返回 401，守卫不消耗有效验证码",
      async () => {
        newCode = (
          await request<{ devCode: string }>("/auth/otp/send", 201, {
            phone: newPhone,
            scene: "bind",
          })
        ).devCode;
        const body = { phone: newPhone, code: newCode };
        const expired = app
          .get(JwtService)
          .sign({ sub: a.user.id, typ: "access" }, { expiresIn: -1 });
        for (const token of [undefined, expired]) {
          await request("/auth/password/change", 401, passwordBody, token);
          await request("/auth/phone/change", 401, body, token);
        }
        const challenge = await prisma.otpChallenge.findUniqueOrThrow({
          where: { phone_scene: { phone: newPhone, scene: "bind" } },
        });
        assert.equal(challenge.attemptCount, 0);
        await assertIdentity();
      },
    );

    await t.test("原密码错误返回 400，哈希、账号及刷新会话不变", async () => {
      const sessions = await sessionRows();
      const result = await request(
        "/auth/password/change",
        400,
        { ...passwordBody, oldPassword: "WrongOld2026!" },
        session.accessToken,
      );
      assert.equal(result.message, "原密码不正确");
      assert.equal((await a.readUser()).passwordHash, originalHash);
      assert.deepEqual(await sessionRows(), sessions);
      await assertIdentity();
      const rotated = await request<
        Pick<Session, "accessToken" | "refreshToken">
      >("/auth/refresh", 201, { refreshToken: session.refreshToken });
      session = { ...session, ...rotated };
      await assertIdentity();
    });

    await t.test(
      "正确原密码可修改，当前身份保留，新密码可以登录同一个账号",
      async () => {
        const same = await request(
          "/auth/password/change",
          400,
          { oldPassword: a.password, newPassword: a.password },
          session.accessToken,
        );
        assert.equal(same.message, "新密码不能与原密码相同");
        const sessions = await sessionRows();
        assert.deepEqual(
          await request(
            "/auth/password/change",
            201,
            passwordBody,
            session.accessToken,
          ),
          { ok: true },
        );
        assert.ok(
          await bcrypt.compare(newPassword, (await a.readUser()).passwordHash!),
        );
        assert.deepEqual(await sessionRows(), sessions);
        await assertIdentity();
        await request("/auth/login", 401, {
          phone: a.user.phone,
          password: a.password,
        });
        const loggedIn = await request<Session>("/auth/login", 201, {
          phone: a.user.phone,
          password: newPassword,
        });
        assert.equal(loggedIn.user.id, a.user.id);
      },
    );

    await t.test(
      "错误验证码返回 400，可修正后继续，不清除刷新会话",
      async () => {
        const sessions = await sessionRows();
        const wrong = newCode === "000000" ? "111111" : "000000";
        const result = await request(
          "/auth/phone/change",
          400,
          { phone: newPhone, code: wrong },
          session.accessToken,
        );
        assert.equal(result.message, "验证码错误或已过期");
        assert.equal((await a.readUser()).phone, a.user.phone);
        assert.deepEqual(await sessionRows(), sessions);
        assert.equal(
          (
            await prisma.otpChallenge.findUniqueOrThrow({
              where: { phone_scene: { phone: newPhone, scene: "bind" } },
            })
          ).attemptCount,
          1,
        );
        await assertIdentity();
      },
    );

    await t.test("号码已占用返回 409，双方账号与登录状态不变", async () => {
      const code = (
        await request<{ devCode: string }>("/auth/otp/send", 201, {
          phone: b.user.phone,
          scene: "bind",
        })
      ).devCode;
      const sessions = await sessionRows();
      const result = await request(
        "/auth/phone/change",
        409,
        { phone: b.user.phone, code },
        session.accessToken,
      );
      assert.equal(result.message, "该手机号已被绑定");
      assert.equal((await b.readUser()).phone, b.user.phone);
      assert.deepEqual(await sessionRows(), sessions);
      await assertIdentity();
    });

    await t.test(
      "有效验证码只消费一次，换号保持同一用户和钱包，新号可以登录",
      async () => {
        const beforeWallet = await prisma.wallet.findUniqueOrThrow({
          where: { userId: a.user.id },
        });
        const sessions = await sessionRows();
        const result = await request(
          "/auth/phone/change",
          201,
          { phone: newPhone, code: newCode },
          session.accessToken,
        );
        assert.equal(result.id, a.user.id);
        assert.equal(result.phone, newPhone);
        assert.equal((await a.readUser()).phone, newPhone);
        assert.deepEqual(await sessionRows(), sessions);
        assert.deepEqual(
          await prisma.wallet.findUniqueOrThrow({
            where: { userId: a.user.id },
          }),
          beforeWallet,
        );
        assert.equal(
          await prisma.otpChallenge.count({ where: { phone: newPhone } }),
          0,
        );
        await request(
          "/auth/phone/change",
          400,
          { phone: newPhone, code: newCode },
          session.accessToken,
        );
        await assertIdentity(newPhone);
        await request("/auth/login", 401, {
          phone: a.user.phone,
          password: newPassword,
        });
        const loggedIn = await request<Session>("/auth/login", 201, {
          phone: newPhone,
          password: newPassword,
        });
        assert.equal(loggedIn.user.id, a.user.id);
      },
    );

    await t.test("账号已注销仍返回 401，而不是业务校验失败", async () => {
      await prisma.user.update({
        where: { id: a.user.id },
        data: { deletedAt: new Date() },
      });
      await request(
        "/auth/password/change",
        401,
        passwordBody,
        session.accessToken,
      );
      await request(
        "/auth/phone/change",
        401,
        { phone: newPhone, code: "123456" },
        session.accessToken,
      );
    });
  },
);
