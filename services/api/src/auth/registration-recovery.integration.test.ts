import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { randomInt, randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { NestFactory } from "@nestjs/core";
import { PrismaClient } from "@prisma/client";
import { AuthService } from "./auth.service";
import { OtpStore } from "./otp.store";
import { configureHttp } from "../http";
import { createProfileFixture } from "../testing/profile-fixture";
import { postgresIntegrationEnabled } from "../testing/postgres";

test(
  "PostgreSQL + HTTP: 注册与密码恢复的原子性和会话撤销",
  { skip: !postgresIntegrationEnabled() },
  async (t) => {
    const { AppModule } = await import("../app.module");
    const app = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    const prisma = new PrismaClient();
    const phones: string[] = [];
    const fixtures: Awaited<ReturnType<typeof createProfileFixture>>[] = [];
    t.after(async () => {
      try {
        await app.close();
        for (const f of fixtures) await f.cleanup();
        await prisma.otpChallenge.deleteMany({
          where: { phone: { in: phones } },
        });
        await prisma.user.deleteMany({ where: { phone: { in: phones } } });
      } finally {
        await prisma.$disconnect();
      }
    });
    configureHttp(app);
    await app.listen(0, "127.0.0.1");
    const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api/auth`;
    const auth = app.get(AuthService),
      otp = app.get(OtpStore);
    const password = "RecoveryTest2026!",
      nextPassword = "RecoveryNext2026!";
    const freshPhone = () => {
      const phone = `197${String(randomInt(100_000_000)).padStart(8, "0")}`;
      phones.push(phone);
      return phone;
    };
    const account = async () => {
      const f = await createProfileFixture("密码恢复测试", 123);
      fixtures.push(f);
      phones.push(f.user.phone!);
      return f;
    };
    const post = (path: string, body: unknown) =>
      fetch(base + path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    const challenge = (phone: string, scene: "register" | "reset" | "login") =>
      prisma.otpChallenge.findUnique({
        where: { phone_scene: { phone, scene } },
      });
    const sessions = (userId: string) =>
      prisma.refreshSession.findMany({
        where: { userId },
        orderBy: { id: "asc" },
      });
    const wrongCode = (code: string) =>
      code === "000000" ? "111111" : "000000";
    // A database trigger makes the real SQL write fail; no route or service response is mocked.
    const failSessionWrite = async (
      phone: string,
      operation: "INSERT" | "UPDATE",
      work: () => Promise<void>,
    ) => {
      assert.match(phone, /^1\d{10}$/);
      const name = `test_auth_${randomUUID().replaceAll("-", "")}`;
      await prisma.$executeRawUnsafe(
        `CREATE FUNCTION "${name}"() RETURNS trigger AS $$ BEGIN IF EXISTS (SELECT 1 FROM "User" WHERE id = NEW."userId" AND phone = '${phone}') THEN RAISE EXCEPTION 'test session write failure'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql`,
      );
      try {
        await prisma.$executeRawUnsafe(
          `CREATE TRIGGER "${name}" BEFORE ${operation} ON "RefreshSession" FOR EACH ROW EXECUTE FUNCTION "${name}"()`,
        );
        try {
          await work();
        } finally {
          await prisma.$executeRawUnsafe(
            `DROP TRIGGER "${name}" ON "RefreshSession"`,
          );
        }
      } finally {
        await prisma.$executeRawUnsafe(`DROP FUNCTION "${name}"()`);
      }
    };

    await t.test(
      "真实发送、重发限制、参数和验证码校验不会创建账号",
      async () => {
        const phone = freshPhone();
        const sent = await post("/otp/send", { phone, scene: "register" });
        assert.equal(sent.status, 201);
        const { devCode } = (await sent.json()) as { devCode: string };
        assert.match(devCode, /^\d{6}$/);
        assert.equal(
          (await post("/otp/send", { phone, scene: "register" })).status,
          429,
        );
        assert.equal(
          (await post("/register", { phone, code: devCode, password: "short" }))
            .status,
          400,
        );
        assert.equal((await challenge(phone, "register"))?.attemptCount, 0);
        for (let i = 1; i <= 5; i++) {
          assert.equal(
            (
              await post("/register", {
                phone,
                code: wrongCode(devCode),
                password,
              })
            ).status,
            401,
          );
          if (i < 5)
            assert.equal((await challenge(phone, "register"))?.attemptCount, i);
        }
        assert.equal(await challenge(phone, "register"), null);
        assert.equal(await prisma.user.count({ where: { phone } }), 0);
      },
    );

    await t.test(
      "注册会话落库失败回滚验证码、账号、钱包和会员；同一验证码可重试",
      async () => {
        const phone = freshPhone(),
          code = await otp.issue(phone, "register");
        const input = { phone, code, password };
        const initial = await challenge(phone, "register");
        await failSessionWrite(phone, "INSERT", async () => {
          assert.equal((await post("/register", input)).status, 500);
          assert.equal(await prisma.user.count({ where: { phone } }), 0);
          assert.deepEqual(await challenge(phone, "register"), initial);
        });
        const response = await post("/register", input);
        assert.equal(response.status, 201);
        const registered = (await response.json()) as {
          user: { id: string };
          refreshToken: string;
        };
        assert.equal(
          await prisma.wallet.count({ where: { userId: registered.user.id } }),
          1,
        );
        assert.equal(
          await prisma.membership.count({
            where: { userId: registered.user.id },
          }),
          1,
        );
        assert.equal((await sessions(registered.user.id)).length, 1);
        assert.equal(await challenge(phone, "register"), null);
        // Direct service call here avoids spending the HTTP registration rate budget again.
        await assert.rejects(
          () => auth.register(phone, code, password),
          /验证码/,
        );
      },
    );

    await t.test(
      "并发注册同一验证码只创建一套账号资产，已注册号码返回 409",
      async () => {
        const phone = freshPhone(),
          code = await otp.issue(phone, "register");
        const results = await Promise.all([
          post("/register", { phone, code, password }),
          post("/register", { phone, code, password }),
        ]);
        assert.deepEqual(results.map((x) => x.status).sort(), [201, 401]);
        const user = await prisma.user.findUniqueOrThrow({ where: { phone } });
        assert.equal((await sessions(user.id)).length, 1);
        assert.equal(
          await prisma.wallet.count({ where: { userId: user.id } }),
          1,
        );
        assert.equal(
          await prisma.membership.count({ where: { userId: user.id } }),
          1,
        );
        const nextCode = await otp.issue(phone, "register");
        await assert.rejects(
          () => auth.register(phone, nextCode, password),
          /已注册/,
        );
      },
    );

    await t.test(
      "验证码登录自动注册也原子提交，失败后可用同一验证码重试",
      async () => {
        const phone = freshPhone(),
          code = await otp.issue(phone, "login");
        await failSessionWrite(phone, "INSERT", async () => {
          assert.equal((await post("/otp/login", { phone, code })).status, 500);
          assert.equal(await prisma.user.count({ where: { phone } }), 0);
          assert.ok(await challenge(phone, "login"));
        });
        assert.equal((await post("/otp/login", { phone, code })).status, 201);
        assert.equal((await post("/otp/login", { phone, code })).status, 401);
      },
    );

    await t.test(
      "错误和过期验证码不改变密码或会话，重置后旧凭证失效且身份资产不变",
      async () => {
        const f = await account(),
          phone = f.user.phone!;
        const [a, b] = await Promise.all([
          auth.loginPassword(phone, f.password),
          auth.loginPassword(phone, f.password),
        ]);
        const before = await sessions(f.user.id);
        const code = await otp.issue(phone, "reset");
        const input = { phone, code, password: nextPassword };
        assert.equal(
          (await post("/password/reset", { ...input, code: wrongCode(code) }))
            .status,
          401,
        );
        assert.equal((await challenge(phone, "reset"))?.attemptCount, 1);
        assert.equal((await f.readUser()).passwordHash, f.user.passwordHash);
        assert.deepEqual(await sessions(f.user.id), before);
        await prisma.otpChallenge.update({
          where: { phone_scene: { phone, scene: "reset" } },
          data: { expiresAt: new Date(Date.now() - 1) },
        });
        assert.equal((await post("/password/reset", input)).status, 401);
        assert.deepEqual(await sessions(f.user.id), before);
        const valid = await otp.issue(phone, "reset");
        // The controller limits password resets to five per minute. The success path
        // here uses the same service against real PostgreSQL; HTTP success is below.
        assert.deepEqual(await auth.resetPassword(phone, valid, nextPassword), {
          ok: true,
        });
        assert.ok(await f.passwordMatches(nextPassword));
        assert.ok((await sessions(f.user.id)).every((x) => x.revokedAt));
        for (const old of [a, b])
          assert.equal(
            (await post("/refresh", { refreshToken: old.refreshToken })).status,
            401,
          );
        assert.equal(
          (await post("/login", { phone, password: f.password })).status,
          401,
        );
        const current = await post("/login", { phone, password: nextPassword });
        assert.equal(current.status, 201);
        assert.equal(
          ((await current.json()) as { user: { id: string } }).user.id,
          f.user.id,
        );
        assert.equal(
          (
            await prisma.wallet.findUniqueOrThrow({
              where: { userId: f.user.id },
            })
          ).diamonds,
          123,
        );
      },
    );

    await t.test(
      "密码重置撤销会话失败时全部回滚，同一验证码恢复后可成功",
      async () => {
        const f = await account(),
          phone = f.user.phone!;
        await auth.loginPassword(phone, f.password);
        const before = await sessions(f.user.id);
        const code = await otp.issue(phone, "reset"),
          initial = await challenge(phone, "reset");
        const input = { phone, code, password: nextPassword };
        await failSessionWrite(phone, "UPDATE", async () => {
          assert.equal((await post("/password/reset", input)).status, 500);
          assert.equal((await f.readUser()).passwordHash, f.user.passwordHash);
          assert.deepEqual(await sessions(f.user.id), before);
          assert.deepEqual(await challenge(phone, "reset"), initial);
        });
        assert.equal((await post("/password/reset", input)).status, 201);
        assert.ok(await f.passwordMatches(nextPassword));
        assert.ok((await sessions(f.user.id)).every((x) => x.revokedAt));
      },
    );

    for (const operation of ["reset", "delete"] as const)
      await t.test(
        `${operation === "reset" ? "重置" : "注销"}先排队时，并发刷新不能延续旧会话`,
        async () => {
          const f = await account(),
            phone = f.user.phone!;
          const old = await auth.loginPassword(phone, f.password);
          const code =
            operation === "reset" ? await otp.issue(phone, "reset") : "";
          let release!: () => void, acquired!: (pid: number) => void;
          const hold = new Promise<void>((resolve) => {
            release = resolve;
          });
          const ready = new Promise<number>((resolve) => {
            acquired = resolve;
          });
          const blocker = prisma.$transaction(
            async (tx) => {
              const [row] = await tx.$queryRaw<
                { pid: number }[]
              >`SELECT pg_backend_pid() AS pid`;
              assert.ok(row);
              await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${f.user.id} FOR UPDATE`;
              acquired(row.pid);
              await hold;
            },
            { timeout: 15_000 },
          );
          const pid = await ready;
          const waitBlocked = async (count: number) => {
            for (let i = 0; i < 100; i++) {
              const rows = await prisma.$queryRaw<{ count: bigint }[]>`
          WITH RECURSIVE blocked(pid) AS (
            SELECT pid FROM pg_stat_activity WHERE ${pid} = ANY(pg_blocking_pids(pid))
            UNION
            SELECT a.pid FROM pg_stat_activity a JOIN blocked b ON b.pid = ANY(pg_blocking_pids(a.pid))
          ) SELECT count(*) FROM blocked`;
              if (Number(rows[0]?.count ?? 0) >= count) return;
              await new Promise((resolve) => setTimeout(resolve, 10));
            }
            throw new Error("expected database lock wait did not occur");
          };
          let reset: Promise<Response> | undefined,
            refresh: Promise<Response> | undefined;
          try {
            reset =
              operation === "reset"
                ? post("/password/reset", {
                    phone,
                    code,
                    password: nextPassword,
                  })
                : fetch(base + "/account", {
                    method: "DELETE",
                    headers: { authorization: `Bearer ${old.accessToken}` },
                  });
            await waitBlocked(1);
            refresh = post("/refresh", { refreshToken: old.refreshToken });
            await waitBlocked(2);
            release();
            await blocker;
            assert.equal(
              (await reset).status,
              operation === "reset" ? 201 : 200,
            );
            assert.equal((await refresh).status, 401);
            assert.ok((await sessions(f.user.id)).every((x) => x.revokedAt));
          } finally {
            release();
            await Promise.allSettled([blocker, reset, refresh]);
          }
        },
      );
  },
);
