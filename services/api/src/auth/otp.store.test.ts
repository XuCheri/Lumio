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
  phone?: string;
  scene?: OtpScene;
  codeHash?: string;
  expiresAt?: { gt: Date };
  attemptCount?: { gte: number } | { lt: number };
};

class FakeConfig {
  constructor(private readonly values: Record<string, string> = {}) {}
  get<T>(key: string): T | undefined {
    return this.values[key] as T | undefined;
  }
}

class FakePrisma {
  readonly rows = new Map<string, Challenge>();
  afterRead?: () => Promise<void>;

  private key(phone: string, scene: OtpScene): string {
    return `${phone}:${scene}`;
  }
  get(phone: string, scene: OtpScene): Challenge | undefined {
    return this.rows.get(this.key(phone, scene));
  }
  // The real SQL's atomic conflict behavior is verified separately in PostgreSQL.
  async $queryRaw(strings: TemplateStringsArray, ...values: string[]) {
    assert.match(strings.join("?"), /ON CONFLICT \(phone, scene\) DO UPDATE/);
    const [id, phone, scene, codeHash] = values as [
      string,
      string,
      OtpScene,
      string,
    ];
    const existing = this.get(phone, scene),
      now = new Date();
    if (existing && now.getTime() - existing.sentAt.getTime() < 60_000)
      return [];
    this.rows.set(this.key(phone, scene), {
      id,
      phone,
      scene,
      codeHash,
      sentAt: now,
      expiresAt: new Date(now.getTime() + 300_000),
      attemptCount: 0,
    });
    return [{ id }];
  }
  private matches(row: Challenge, where: ChallengeWhere) {
    return (
      row.id === where.id &&
      (where.phone === undefined || row.phone === where.phone) &&
      (where.scene === undefined || row.scene === where.scene) &&
      (where.codeHash === undefined || row.codeHash === where.codeHash) &&
      (!where.expiresAt || row.expiresAt > where.expiresAt.gt) &&
      (!where.attemptCount ||
        ("gte" in where.attemptCount
          ? row.attemptCount >= where.attemptCount.gte
          : row.attemptCount < where.attemptCount.lt))
    );
  }
  readonly otpChallenge = {
    findUnique: async ({
      where,
    }: {
      where: { phone_scene: { phone: string; scene: OtpScene } };
    }): Promise<Challenge | null> => {
      const { phone, scene } = where.phone_scene;
      const row = this.get(phone, scene),
        snapshot = row ? { ...row } : null;
      await this.afterRead?.();
      return snapshot;
    },
    updateMany: async ({
      where,
      data,
    }: {
      where: ChallengeWhere;
      data: { attemptCount: { increment: number } };
    }): Promise<{ count: number }> => {
      const row = [...this.rows.values()].find((row) =>
        this.matches(row, where),
      );
      if (!row) return { count: 0 };
      row.attemptCount += data.attemptCount.increment;
      return { count: 1 };
    },
    deleteMany: async ({
      where,
    }: {
      where: ChallengeWhere;
    }): Promise<{ count: number }> => {
      for (const [key, row] of this.rows) {
        if (!this.matches(row, where)) continue;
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
  const code = await store.issue(phone, "register");
  const wrong = code === "000000" ? "111111" : "000000";

  for (let attempt = 1; attempt <= 4; attempt += 1) {
    assert.equal(await store.verify(phone, "register", wrong), false);
    assert.equal(prisma.get(phone, "register")?.attemptCount, attempt);
  }

  assert.equal(await store.verify(phone, "register", wrong), false);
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

test("签发生成独立代号，旧发送失败不撤销后来同码挑战", async () => {
  const { prisma, store } = setup();
  const phone = "13800138000";
  const first = await store.issueDispatch(phone, "login");
  const original = prisma.get(phone, "login")!;
  original.sentAt = new Date(Date.now() - 60_001);
  const second = await store.issueDispatch(phone, "login");
  const next = prisma.get(phone, "login")!;
  next.codeHash = original.codeHash; // Even the same six digits must be isolated by generation.
  assert.notEqual(first.generation, second.generation);
  await store.discard(phone, "login", first.generation);
  assert.equal(prisma.get(phone, "login")?.id, second.generation);
  await store.discard(phone, "reset", second.generation);
  assert.equal(prisma.get(phone, "login")?.id, second.generation);
  await store.discard(phone, "login", second.generation);
  assert.equal(prisma.get(phone, "login"), undefined);
});

for (const late of ["expired", "wrong", "correct"] as const) {
  test(`迟到的 ${late} 验证不能修改新代挑战`, async () => {
    const { prisma, store } = setup();
    const phone = "13800138000";
    const first = await store.issueDispatch(phone, "login");
    const row = prisma.get(phone, "login")!;
    row.sentAt = new Date(Date.now() - 60_001);
    if (late === "expired") row.expiresAt = new Date(Date.now() - 1);
    let release!: () => void, read!: () => void;
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    const captured = new Promise<void>((resolve) => {
      read = resolve;
    });
    prisma.afterRead = async () => {
      read();
      await blocked;
    };
    const verifying = store.verify(
      phone,
      "login",
      late === "wrong"
        ? first.code === "000000"
          ? "111111"
          : "000000"
        : first.code,
    );
    await captured;
    await store.issueDispatch(phone, "login");
    const next = prisma.get(phone, "login")!;
    next.codeHash = row.codeHash;
    const snapshot = { ...next };
    release();
    assert.equal(await verifying, false);
    assert.deepEqual(prisma.get(phone, "login"), snapshot);
  });
}

test("读后达到错误上限的正确验证码也不能被消费", async () => {
  const { prisma, store } = setup();
  const phone = "13800138000",
    code = await store.issue(phone, "login");
  prisma.afterRead = async () => {
    prisma.get(phone, "login")!.attemptCount = 5;
  };
  assert.equal(await store.verify(phone, "login", code), false);
});
