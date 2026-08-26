import "reflect-metadata";

import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";

import { HttpException, HttpStatus } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";

import type { PrismaService } from "../prisma/prisma.service";
import { OtpStore, type OtpScene } from "./otp.store";

type Challenge = {
  id: string;
  phone: string;
  scene: OtpScene;
  codeHash: string;
  expiresAt: Date;
  sentAt: Date;
  attemptCount: number;
};

type ChallengeWhere = {
  id: string;
  codeHash?: string;
  attemptCount?: { gte: number };
};

class FakeConfig {
  constructor(private readonly values: Record<string, string> = {}) {}

  get<T>(key: string): T | undefined {
    return this.values[key] as T | undefined;
  }
}

class FakePrisma {
  readonly rows = new Map<string, Challenge>();
  private nextId = 1;

  private key(phone: string, scene: OtpScene): string {
    return `${phone}:${scene}`;
  }

  get(phone: string, scene: OtpScene): Challenge | undefined {
    return this.rows.get(this.key(phone, scene));
  }

  readonly otpChallenge = {
    findUnique: async ({
      where,
    }: {
      where: { phone_scene: { phone: string; scene: OtpScene } };
    }): Promise<Challenge | null> => {
      const { phone, scene } = where.phone_scene;
      return this.get(phone, scene) ?? null;
    },

    upsert: async ({
      where,
      create,
      update,
    }: {
      where: { phone_scene: { phone: string; scene: OtpScene } };
      create: Omit<Challenge, "id">;
      update: Pick<
        Challenge,
        "codeHash" | "expiresAt" | "sentAt" | "attemptCount"
      >;
    }): Promise<Challenge> => {
      const { phone, scene } = where.phone_scene;
      const key = this.key(phone, scene);
      const current = this.rows.get(key);
      const saved = current
        ? Object.assign(current, update)
        : { id: `challenge-${this.nextId++}`, ...create };
      this.rows.set(key, saved);
      return saved;
    },

    update: async ({
      where,
      data,
    }: {
      where: { id: string };
      data: { attemptCount: { increment: number } };
    }): Promise<Challenge> => {
      const found = [...this.rows.values()].find((row) => row.id === where.id);
      if (!found)
        throw Object.assign(new Error("not found"), { code: "P2025" });
      found.attemptCount += data.attemptCount.increment;
      return found;
    },

    deleteMany: async ({
      where,
    }: {
      where: ChallengeWhere;
    }): Promise<{ count: number }> => {
      for (const [key, row] of this.rows) {
        if (row.id !== where.id) continue;
        if (where.codeHash !== undefined && row.codeHash !== where.codeHash) {
          continue;
        }
        if (
          where.attemptCount !== undefined &&
          row.attemptCount < where.attemptCount.gte
        ) {
          continue;
        }
        this.rows.delete(key);
        return { count: 1 };
      }
      return { count: 0 };
    },
  };
}

function setup(values: Record<string, string> = {}): {
  prisma: FakePrisma;
  store: OtpStore;
} {
  const prisma = new FakePrisma();
  const config = new FakeConfig({
    NODE_ENV: "test",
    OTP_SECRET: "test-otp-secret",
    ...values,
  });
  return {
    prisma,
    store: new OtpStore(
      prisma as unknown as PrismaService,
      config as unknown as ConfigService,
    ),
  };
}

test("issue 生成随机六位验证码且数据库只保存 HMAC", async () => {
  const { prisma, store } = setup();
  const codes = new Set<string>();

  for (let index = 0; index < 12; index += 1) {
    const phone = `13800138${index.toString().padStart(3, "0")}`;
    const code = await store.issue(phone, "login");
    const saved = prisma.get(phone, "login");

    assert.match(code, /^\d{6}$/);
    assert.ok(saved);
    assert.notEqual(saved.codeHash, code);
    assert.equal(
      saved.codeHash,
      createHmac("sha256", "test-otp-secret")
        .update(`${phone}:login:${code}`)
        .digest("hex"),
    );
    codes.add(code);
  }

  assert.ok(codes.size > 1, "验证码不应是固定值");
});

test("同手机号同场景 60 秒内不能重复发送", async () => {
  const { prisma, store } = setup();
  const phone = "13800138000";

  await store.issue(phone, "login");
  await assert.rejects(store.issue(phone, "login"), (error: unknown) => {
    assert.ok(error instanceof HttpException);
    assert.equal(error.getStatus(), HttpStatus.TOO_MANY_REQUESTS);
    return true;
  });

  const saved = prisma.get(phone, "login");
  assert.ok(saved);
  saved.sentAt = new Date(Date.now() - 60_001);
  await assert.doesNotReject(store.issue(phone, "login"));
});

test("错误五次后删除验证码", async () => {
  const { prisma, store } = setup();
  const phone = "13800138000";
  await store.issue(phone, "register");

  for (let attempt = 1; attempt <= 4; attempt += 1) {
    assert.equal(await store.verify(phone, "register", "000000"), false);
    assert.equal(prisma.get(phone, "register")?.attemptCount, attempt);
  }

  assert.equal(await store.verify(phone, "register", "000000"), false);
  assert.equal(prisma.get(phone, "register"), undefined);
});

test("正确验证码验证成功后立即一次性消费", async () => {
  const { store } = setup();
  const phone = "13800138000";
  const code = await store.issue(phone, "bind");

  assert.equal(await store.verify(phone, "bind", code), true);
  assert.equal(await store.verify(phone, "bind", code), false);
});

test("过期验证码验证失败并从数据库删除", async () => {
  const { prisma, store } = setup();
  const phone = "13800138000";
  const code = await store.issue(phone, "reset");
  const saved = prisma.get(phone, "reset");
  assert.ok(saved);
  saved.expiresAt = new Date(Date.now() - 1);

  assert.equal(await store.verify(phone, "reset", code), false);
  assert.equal(prisma.get(phone, "reset"), undefined);
});

test("生产环境缺少 OTP_SECRET 时拒绝启动", () => {
  const prisma = new FakePrisma();
  const config = new FakeConfig({ NODE_ENV: "production" });

  assert.throws(
    () =>
      new OtpStore(
        prisma as unknown as PrismaService,
        config as unknown as ConfigService,
      ),
    /OTP_SECRET/,
  );
});
