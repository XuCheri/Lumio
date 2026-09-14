import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { randomInt } from "node:crypto";
import type { AddressInfo } from "node:net";
import { BadGatewayException, HttpException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { PrismaClient } from "@prisma/client";
import { configureHttp } from "../http";
import type { PrismaService } from "../prisma/prisma.service";
import { postgresIntegrationEnabled } from "../testing/postgres";
import { OtpStore } from "./otp.store";
import { SmsDeliveryUncertainException, SmsService } from "./sms.service";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

test(
  "PostgreSQL + HTTP: OTP 签发与迟到发送结果按代隔离",
  {
    skip: !postgresIntegrationEnabled(),
  },
  async (t) => {
    const prisma = new PrismaClient(),
      other = new PrismaClient();
    const phones: string[] = [];
    const config = new ConfigService({
      NODE_ENV: "test",
      OTP_SECRET: process.env.OTP_SECRET,
    });
    const store = new OtpStore(prisma as unknown as PrismaService, config);
    const secondStore = new OtpStore(other as unknown as PrismaService, config);
    t.after(async () => {
      try {
        await prisma.otpChallenge.deleteMany({
          where: { phone: { in: phones } },
        });
        await prisma.user.deleteMany({ where: { phone: { in: phones } } });
      } finally {
        await Promise.all([prisma.$disconnect(), other.$disconnect()]);
      }
    });
    const phone = () => {
      const value = `197${String(randomInt(100_000_000)).padStart(8, "0")}`;
      phones.push(value);
      return value;
    };
    const row = (value: string) =>
      prisma.otpChallenge.findUnique({
        where: { phone_scene: { phone: value, scene: "login" } },
      });
    const age = (value: string) =>
      prisma.otpChallenge.update({
        where: { phone_scene: { phone: value, scene: "login" } },
        data: { sentAt: new Date(Date.now() - 61_000) },
      });
    async function httpApp() {
      const { AppModule } = await import("../app.module");
      const app = await NestFactory.create(AppModule, {
        logger: false,
        abortOnError: false,
      });
      try {
        configureHttp(app);
        await app.listen(0, "127.0.0.1");
      } catch (error) {
        await app.close();
        throw error;
      }
      const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api/auth`;
      return {
        app,
        sms: app.get(SmsService),
        post: (path: string, body: unknown) =>
          fetch(base + path, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(15_000),
          }),
      };
    }

    await t.test(
      "不同 Prisma 连接同时首次签发和冷却后重发都仅一条成功",
      async () => {
        const number = phone();
        for (const resend of [false, true]) {
          const old = resend ? await age(number) : null;
          const results = await Promise.allSettled(
            Array.from({ length: 12 }, (_, i) =>
              (i % 2 ? store : secondStore).issueDispatch(number, "login"),
            ),
          );
          const accepted = results.filter((r) => r.status === "fulfilled");
          assert.equal(accepted.length, 1);
          for (const failure of results.filter(
            (r) => r.status === "rejected",
          )) {
            assert.ok(failure.reason instanceof HttpException);
            assert.equal(failure.reason.getStatus(), 429);
          }
          const saved = await row(number);
          assert.ok(saved);
          assert.equal(saved.id, accepted[0]!.value.generation);
          if (old) assert.notEqual(saved.id, old.id);
          assert.equal(
            await prisma.otpChallenge.count({
              where: { phone: number, scene: "login" },
            }),
            1,
          );
        }
        // Different scenes remain independent.
        await store.issueDispatch(number, "reset");
      },
    );

    await t.test(
      "非 UTC 数据库会话保持五分钟有效期和 UTC 旧记录的重发冷却",
      async () => {
        for (const timeZone of ["Asia/Shanghai", "America/Los_Angeles"]) {
          const number = phone();
          await prisma.$transaction(async (tx) => {
            // SET LOCAL applies only to this owned test transaction, never other sessions.
            await tx.$queryRaw`SELECT set_config('TimeZone', ${timeZone}, true)`;
            const settings = await tx.$queryRaw<{ zone: string }[]>`
            SELECT current_setting('TimeZone') AS zone`;
            assert.equal(settings[0]!.zone, timeZone);
            const zoned = new OtpStore(tx as unknown as PrismaService, config);
            const before = Date.now();
            const first = await zoned.issueDispatch(number, "login");
            const created = await tx.otpChallenge.findUniqueOrThrow({
              where: { id: first.generation },
            });
            assert.ok(created.sentAt.getTime() >= before - 1000);
            assert.ok(created.sentAt.getTime() <= Date.now() + 1000);
            assert.equal(
              created.expiresAt.getTime() - created.sentAt.getTime(),
              300_000,
            );
            const tooSoon = async () =>
              assert.rejects(
                zoned.issueDispatch(number, "login"),
                (error: unknown) => {
                  assert.ok(error instanceof HttpException);
                  assert.equal(error.getStatus(), 429);
                  return true;
                },
              );
            await tooSoon();
            // Prior releases wrote UTC Date values through Prisma; their cooldown
            // must remain intact when the new SQL runs in a non-UTC connection.
            await tx.otpChallenge.update({
              where: { id: first.generation },
              data: { sentAt: new Date(Date.now() - 30_000) },
            });
            await tooSoon();
            await tx.otpChallenge.update({
              where: { id: first.generation },
              data: { sentAt: new Date(Date.now() - 61_000) },
            });
            const next = await zoned.issueDispatch(number, "login");
            assert.notEqual(next.generation, first.generation);
            const resent = await tx.otpChallenge.findUniqueOrThrow({
              where: { id: next.generation },
            });
            assert.ok(Math.abs(resent.sentAt.getTime() - Date.now()) < 1000);
            assert.equal(
              resent.expiresAt.getTime() - resent.sentAt.getTime(),
              300_000,
            );
            assert.equal(await zoned.verify(number, "login", next.code), true);
          });
        }
      },
    );

    await t.test("三个并发 HTTP 发送仅一个到短信网关", async (st) => {
      const { app, sms, post } = await httpApp();
      st.after(() => app.close());
      const send = st.mock.method(sms, "send", async () => ({ sent: true }));
      const number = phone();
      const responses = await Promise.all(
        Array.from({ length: 3 }, () =>
          post("/otp/send", { phone: number, scene: "login" }),
        ),
      );
      assert.deepEqual(responses.map((r) => r.status).sort(), [201, 429, 429]);
      assert.equal(send.mock.callCount(), 1);
      for (const response of responses) {
        const body = (await response.json()) as Record<string, unknown>;
        assert.equal(Object.hasOwn(body, "devCode"), false);
        assert.equal(Object.hasOwn(body, "generation"), false);
      }
      assert.equal(await prisma.user.count({ where: { phone: number } }), 0);
    });

    await t.test(
      "旧网关请求迟到失败不删除新签发，即使新旧验证码 HMAC 相同",
      async (st) => {
        const { app, sms, post } = await httpApp();
        const entered = deferred(),
          release = deferred();
        st.after(async () => {
          release.resolve();
          await app.close();
        });
        let calls = 0;
        st.mock.method(sms, "send", async () => {
          if (++calls === 1) {
            entered.resolve();
            await release.promise;
            throw new BadGatewayException("测试网关明确拒绝");
          }
          return { sent: true };
        });
        const number = phone();
        const pending = post("/otp/send", { phone: number, scene: "login" });
        try {
          await entered.promise;
          const first = await age(number);
          const sent = await post("/otp/send", {
            phone: number,
            scene: "login",
          });
          assert.equal(sent.status, 201);
          await sent.json();
          const next = await row(number);
          assert.ok(next);
          assert.notEqual(first.id, next.id);
          const equalCode = await prisma.otpChallenge.update({
            where: { id: next.id },
            data: { codeHash: first.codeHash },
          });
          release.resolve();
          const failed = await pending;
          assert.equal(failed.status, 502);
          await failed.json();
          assert.deepEqual(await row(number), equalCode);
        } finally {
          release.resolve();
          await pending;
        }
      },
    );

    await t.test("明确发送失败仅撤销自己的挑战并允许立即重试", async (st) => {
      const { app, sms, post } = await httpApp();
      st.after(() => app.close());
      let calls = 0;
      st.mock.method(sms, "send", async () => {
        if (++calls === 1) throw new BadGatewayException("测试网关明确拒绝");
        return { sent: true };
      });
      const number = phone();
      const rejected = await post("/otp/send", {
        phone: number,
        scene: "login",
      });
      assert.equal(rejected.status, 502);
      await rejected.json();
      assert.equal(await row(number), null);
      const accepted = await post("/otp/send", {
        phone: number,
        scene: "login",
      });
      assert.equal(accepted.status, 201);
      await accepted.json();
      assert.ok(await row(number));
    });

    await t.test(
      "发送结果不确定保留挑战和冷却，原短信仍可完成真实 HTTP 登录",
      async (st) => {
        const { app, sms, post } = await httpApp();
        st.after(() => app.close());
        let capturedCode = "";
        const send = st.mock.method(
          sms,
          "send",
          async (_phone: string, code: string) => {
            capturedCode = code;
            throw new SmsDeliveryUncertainException();
          },
        );
        const number = phone();
        const uncertain = await post("/otp/send", {
          phone: number,
          scene: "login",
        });
        assert.equal(uncertain.status, 502);
        const responseText = await uncertain.text();
        assert.ok(!responseText.includes(capturedCode));
        const saved = await row(number);
        assert.ok(saved);
        assert.notEqual(saved.codeHash, capturedCode);
        const retry = await post("/otp/send", {
          phone: number,
          scene: "login",
        });
        assert.equal(retry.status, 429);
        await retry.json();
        assert.equal(send.mock.callCount(), 1);
        assert.deepEqual(await row(number), saved);
        const login = await post("/otp/login", {
          phone: number,
          code: capturedCode,
        });
        assert.equal(login.status, 201);
        const session = (await login.json()) as { user: { phone: string } };
        assert.equal(session.user.phone, number);
        assert.equal(await row(number), null);
        assert.equal(await prisma.user.count({ where: { phone: number } }), 1);
      },
    );

    for (const kind of ["expired", "wrong", "correct"] as const) {
      await t.test(
        `迟到的 ${kind} 校验实际 SQL 不删除或累加新代挑战`,
        async () => {
          const number = phone();
          const first = await store.issueDispatch(number, "login");
          await age(number);
          if (kind === "expired")
            await prisma.otpChallenge.update({
              where: { id: first.generation },
              data: { expiresAt: new Date(Date.now() - 1) },
            });
          const entered = deferred(),
            release = deferred();
          // Only pause the real database read; all subsequent writes go to PostgreSQL.
          const paused = new OtpStore(
            {
              otpChallenge: {
                findUnique: async (
                  args: Parameters<typeof prisma.otpChallenge.findUnique>[0],
                ) => {
                  const snapshot = await prisma.otpChallenge.findUnique(args);
                  entered.resolve();
                  await release.promise;
                  return snapshot;
                },
                updateMany: prisma.otpChallenge.updateMany.bind(
                  prisma.otpChallenge,
                ),
                deleteMany: prisma.otpChallenge.deleteMany.bind(
                  prisma.otpChallenge,
                ),
              },
            } as unknown as PrismaService,
            config,
          );
          const code =
            kind === "wrong"
              ? first.code === "000000"
                ? "111111"
                : "000000"
              : first.code;
          const pending = paused.verify(number, "login", code);
          try {
            await entered.promise;
            const old = await row(number);
            const next = await store.issueDispatch(number, "login");
            assert.notEqual(next.generation, first.generation);
            const saved = await prisma.otpChallenge.update({
              where: { id: next.generation },
              data: { codeHash: old!.codeHash },
            });
            release.resolve();
            assert.equal(await pending, false);
            assert.deepEqual(await row(number), saved);
          } finally {
            release.resolve();
            await pending;
          }
        },
      );
    }

    await t.test(
      "并发错误请求原子用尽五次预算，正确码只允许一次消费",
      async () => {
        const number = phone(),
          code = await store.issue(number, "login");
        const wrong = code === "000000" ? "111111" : "000000";
        assert.ok(
          (
            await Promise.all(
              Array.from({ length: 10 }, () =>
                store.verify(number, "login", wrong),
              ),
            )
          ).every((v) => !v),
        );
        assert.equal(await row(number), null);
        const next = await store.issue(number, "login");
        const results = await Promise.all(
          Array.from({ length: 8 }, () => store.verify(number, "login", next)),
        );
        assert.equal(results.filter(Boolean).length, 1);
      },
    );
  },
);
