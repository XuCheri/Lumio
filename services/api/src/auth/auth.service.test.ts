import "reflect-metadata";

import assert from "node:assert/strict";
import test from "node:test";

import { BadRequestException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import type { User } from "@prisma/client";
import * as bcrypt from "bcryptjs";

import { PrismaService } from "../prisma/prisma.service";
import { AuthService } from "./auth.service";
import { OtpStore } from "./otp.store";
import { SmsService } from "./sms.service";
import { ProfileService } from "./profile.service";
import type { ObjectStorage } from "../storage/object-storage";

const ACCESS_SECRET = "test-access-secret";
const REFRESH_SECRET = "test-refresh-secret";

type StoredSession = {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedById: string | null;
  createdAt: Date;
};

type SessionWhere = {
  id?: string;
  userId?: string;
  tokenHash?: string;
  revokedAt?: null;
  expiresAt?: { gt: Date };
};

class FakePrisma {
  readonly sessions = new Map<string, StoredSession>();
  readonly users = new Map<string, User>();
  readonly identities = new Map<string, { id: string; userId: string }>();
  readonly auditRows = { wallets: 1, ledgerEntries: 2 };

  readonly user = {
    findUnique: async ({ where }: { where: { id?: string; phone?: string } }) =>
      [...this.users.values()].find(
        (user) => user.id === where.id || user.phone === where.phone,
      ) ?? null,
    create: async (): Promise<User> => {
      throw new Error("unexpected user.create in auth service test");
    },
    delete: async (): Promise<User> => {
      throw new Error("unexpected user.delete in auth service test");
    },
    update: async ({
      where,
      data,
    }: {
      where: { id: string };
      data: Partial<User>;
    }): Promise<User> => {
      const current = this.users.get(where.id);
      if (!current) throw new Error("user not found");
      Object.assign(current, data, { updatedAt: new Date() });
      return current;
    },
  };

  readonly authIdentity = {
    deleteMany: async ({ where }: { where: { userId: string } }) => {
      let count = 0;
      for (const [id, identity] of this.identities) {
        if (identity.userId !== where.userId) continue;
        this.identities.delete(id);
        count += 1;
      }
      return { count };
    },
  };

  readonly userPoolFavorite = { deleteMany: async () => ({ count: 0 }) };
  readonly userPoolHistory = { deleteMany: async () => ({ count: 0 }) };

  readonly refreshSession = {
    create: async ({
      data,
    }: {
      data: {
        id: string;
        userId: string;
        tokenHash: string;
        expiresAt: Date;
        revokedAt?: Date | null;
        replacedById?: string | null;
        createdAt?: Date;
      };
    }): Promise<StoredSession> => {
      const session: StoredSession = {
        ...data,
        revokedAt: data.revokedAt ?? null,
        replacedById: data.replacedById ?? null,
        createdAt: data.createdAt ?? new Date(),
      };
      this.sessions.set(session.id, session);
      return session;
    },
    findUnique: async ({ where }: { where: { id: string } }) =>
      this.sessions.get(where.id) ?? null,
    updateMany: async ({
      where,
      data,
    }: {
      where: SessionWhere;
      data: { revokedAt?: Date; replacedById?: string };
    }): Promise<{ count: number }> => {
      let count = 0;
      for (const session of this.sessions.values()) {
        if (where.id !== undefined && session.id !== where.id) continue;
        if (where.userId !== undefined && session.userId !== where.userId)
          continue;
        if (
          where.tokenHash !== undefined &&
          session.tokenHash !== where.tokenHash
        )
          continue;
        if (where.revokedAt === null && session.revokedAt !== null) continue;
        if (where.expiresAt?.gt && session.expiresAt <= where.expiresAt.gt)
          continue;

        if (data.revokedAt !== undefined) session.revokedAt = data.revokedAt;
        if (data.replacedById !== undefined)
          session.replacedById = data.replacedById;
        count += 1;
      }
      return { count };
    },
  };

  async $transaction<T>(work: (tx: FakePrisma) => Promise<T>): Promise<T> {
    return work(this);
  }

  async $queryRaw(_query: TemplateStringsArray, id: string) {
    return this.users.has(id) ? [{ id }] : [];
  }
}

function user(id = "user-1"): User {
  const now = new Date();
  return {
    id,
    phone: "13800138000",
    passwordHash: null,
    nickname: "测试旅人",
    avatarUrl: null,
    bio: null,
    lumioNo: null,
    level: 1,
    ageVerified: false,
    isCreator: false,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
}

function fixture(): {
  auth: AuthService;
  jwt: JwtService;
  prisma: FakePrisma;
} {
  const prisma = new FakePrisma();
  const existingUser = user();
  prisma.users.set(existingUser.id, existingUser);
  const jwt = new JwtService();
  const otp = {
    issue: async () => "123456",
    issueDispatch: async () => ({
      code: "123456",
      generation: "test-dispatch",
    }),
    verify: async () => true,
    consume: async (
      _phone: string,
      _scene: string,
      _code: string,
      work: (tx: FakePrisma) => Promise<unknown>,
    ) => ({ valid: true, value: await work(prisma) }),
    discard: async () => undefined,
  } as unknown as OtpStore;
  const sms = {
    send: async () => ({ sent: false, devCode: "123456" }),
  } as unknown as SmsService;
  const config = new ConfigService({
    JWT_ACCESS_SECRET: ACCESS_SECRET,
    JWT_REFRESH_SECRET: REFRESH_SECRET,
  });

  return {
    auth: new AuthService(
      prisma as unknown as PrismaService,
      jwt,
      otp,
      sms,
      config,
      new ProfileService(
        prisma as unknown as PrismaService,
        {} as ObjectStorage,
      ),
    ),
    jwt,
    prisma,
  };
}

type JwtPayload = {
  sub: string;
  typ?: string;
  sid?: string;
  iat: number;
  exp: number;
};

test("登录创建哈希会话，并使用独立密钥和规定有效期", async () => {
  const { auth, jwt, prisma } = fixture();
  const session = await auth.loginOtp("13800138000", "123456");

  const access = jwt.verify<JwtPayload>(session.accessToken, {
    secret: ACCESS_SECRET,
  });
  const refresh = jwt.verify<JwtPayload>(session.refreshToken, {
    secret: REFRESH_SECRET,
  });

  assert.equal(access.sub, "user-1");
  assert.equal(access.typ, "access");
  assert.equal(access.exp - access.iat, 15 * 60);
  assert.equal(refresh.sub, "user-1");
  assert.equal(refresh.typ, "refresh");
  assert.equal(refresh.exp - refresh.iat, 30 * 24 * 60 * 60);
  assert.ok(refresh.sid);
  assert.throws(() =>
    jwt.verify(session.refreshToken, { secret: ACCESS_SECRET }),
  );
  assert.throws(() =>
    jwt.verify(session.accessToken, { secret: REFRESH_SECRET }),
  );

  const stored = prisma.sessions.get(refresh.sid!);
  assert.ok(stored);
  assert.match(stored.tokenHash, /^[a-f0-9]{64}$/);
  assert.notEqual(stored.tokenHash, session.refreshToken);
});

test("refresh 单次轮换，重放旧令牌会撤销替代会话", async () => {
  const { auth, jwt, prisma } = fixture();
  const initial = await auth.loginOtp("13800138000", "123456");
  const initialPayload = jwt.verify<JwtPayload>(initial.refreshToken, {
    secret: REFRESH_SECRET,
  });

  const rotated = await auth.refresh(initial.refreshToken);
  const rotatedPayload = jwt.verify<JwtPayload>(rotated.refreshToken, {
    secret: REFRESH_SECRET,
  });

  assert.notEqual(rotated.refreshToken, initial.refreshToken);
  assert.ok(prisma.sessions.get(initialPayload.sid!)?.revokedAt);
  assert.equal(
    prisma.sessions.get(initialPayload.sid!)?.replacedById,
    rotatedPayload.sid,
  );
  assert.equal(prisma.sessions.get(rotatedPayload.sid!)?.revokedAt, null);

  await assert.rejects(
    () => auth.refresh(initial.refreshToken),
    UnauthorizedException,
  );
  assert.ok(prisma.sessions.get(rotatedPayload.sid!)?.revokedAt);
  await assert.rejects(
    () => auth.refresh(rotated.refreshToken),
    UnauthorizedException,
  );
});

test("logout 可重复调用，且只撤销指定 refresh 会话", async () => {
  const { auth, jwt, prisma } = fixture();
  const first = await auth.loginOtp("13800138000", "123456");
  const second = await auth.loginOtp("13800138000", "123456");
  const firstPayload = jwt.verify<JwtPayload>(first.refreshToken, {
    secret: REFRESH_SECRET,
  });
  const secondPayload = jwt.verify<JwtPayload>(second.refreshToken, {
    secret: REFRESH_SECRET,
  });

  assert.deepEqual(await auth.logout(first.refreshToken), { ok: true });
  assert.deepEqual(await auth.logout(first.refreshToken), { ok: true });
  assert.ok(prisma.sessions.get(firstPayload.sid!)?.revokedAt);
  assert.equal(prisma.sessions.get(secondPayload.sid!)?.revokedAt, null);

  const rotatedSecond = await auth.refresh(second.refreshToken);
  assert.notEqual(rotatedSecond.refreshToken, second.refreshToken);
  await assert.rejects(() => auth.logout(second.accessToken), {
    name: "UnauthorizedException",
  });
});

test("注销撤销全部会话并去标识化，但保留钱包与交易审计", async () => {
  const { auth, prisma } = fixture();
  const current = prisma.users.get("user-1");
  assert.ok(current);
  Object.assign(current, {
    passwordHash: "password-hash",
    avatarUrl: "https://example.test/avatar.png",
    bio: "private bio",
    lumioNo: "LUMIO-10001",
    isCreator: true,
  });
  prisma.identities.set("identity-1", {
    id: "identity-1",
    userId: current.id,
  });
  await auth.loginOtp(current.phone!, "123456");
  await auth.loginOtp(current.phone!, "123456");

  assert.deepEqual(await auth.deleteAccount(current.id), { deleted: true });

  assert.ok(
    [...prisma.sessions.values()].every((session) => session.revokedAt),
  );
  assert.equal(prisma.identities.size, 0);
  assert.equal(current.phone, null);
  assert.equal(current.passwordHash, null);
  assert.equal(current.nickname, "已注销用户");
  assert.equal(current.avatarUrl, null);
  assert.equal(current.bio, null);
  assert.equal(current.lumioNo, null);
  assert.equal(current.isCreator, false);
  assert.ok(current.deletedAt instanceof Date);
  assert.deepEqual(prisma.auditRows, { wallets: 1, ledgerEntries: 2 });
});

test("重置密码写入新哈希并撤销全部会话", async () => {
  const { auth, prisma } = fixture();
  const current = prisma.users.get("user-1");
  assert.ok(current);
  await auth.loginOtp(current.phone!, "123456");
  assert.equal(
    [...prisma.sessions.values()].filter((s) => !s.revokedAt).length,
    1,
  );

  assert.deepEqual(
    await auth.resetPassword(current.phone!, "123456", "Newpass12"),
    { ok: true },
  );
  assert.ok(current.passwordHash);
  assert.ok(await bcrypt.compare("Newpass12", current.passwordHash));
  assert.ok(
    [...prisma.sessions.values()].every((session) => session.revokedAt),
  );
});

test("密码校验与会话写入之间密码已更新，旧密码不能创建会话", async () => {
  const { auth, prisma } = fixture();
  const current = prisma.users.get("user-1")!;
  current.passwordHash = await bcrypt.hash("Oldpass12", 4);
  const changedHash = await bcrypt.hash("Newpass12", 4);
  const transaction = prisma.$transaction.bind(prisma);
  prisma.$transaction = async (work) => {
    // A different request commits a recovery after the password comparison.
    current.passwordHash = changedHash;
    return transaction(work);
  };
  await assert.rejects(
    () => auth.loginPassword(current.phone!, "Oldpass12"),
    UnauthorizedException,
  );
  assert.equal(prisma.sessions.size, 0);
});

test("修改密码校验原密码，无密码账号被拒绝", async () => {
  const { auth, prisma } = fixture();
  await assert.rejects(
    () => auth.changePassword("user-1", "whatever1", "Newpass12"),
    /尚未设置密码/,
  );

  const current = prisma.users.get("user-1");
  assert.ok(current);
  current.passwordHash = await bcrypt.hash("Oldpass12", 4);
  await assert.rejects(
    () => auth.changePassword("user-1", "Wrongpass1", "Newpass12"),
    BadRequestException,
  );
  assert.deepEqual(
    await auth.changePassword("user-1", "Oldpass12", "Newpass12"),
    {
      ok: true,
    },
  );
  assert.ok(await bcrypt.compare("Newpass12", current.passwordHash!));
});

test("换绑手机号拒绝占用号，成功后返回新号", async () => {
  const { auth, prisma } = fixture();
  prisma.users.set("user-2", user("user-2"));
  const taken = prisma.users.get("user-2")!;
  taken.phone = "13900139000";

  await assert.rejects(
    () => auth.changePhone("user-1", "13900139000", "123456"),
    /已被绑定/,
  );
  const updated = await auth.changePhone("user-1", "13700137000", "123456");
  assert.equal(updated.phone, "13700137000");
});

test("更新资料会修剪昵称并返回服务端权威用户", async () => {
  const { auth, prisma } = fixture();

  const updated = await auth.updateProfile("user-1", "  海盐旅人  ");

  assert.equal(updated.nickname, "海盐旅人");
  assert.equal(prisma.users.get("user-1")?.nickname, "海盐旅人");
});

test("旧客户端只更新昵称保留头像和签名，显式空值才清除", async () => {
  const { auth, prisma } = fixture();
  const current = prisma.users.get("user-1")!;
  current.avatarUrl = "https://example.test/avatar.png";
  current.bio = "云端签名";
  const legacy = await auth.updateProfile(current.id, { nickname: "新昵称" });
  assert.equal(legacy.bio, "云端签名");
  assert.equal(legacy.avatarUrl, "https://example.test/avatar.png");
  const changed = await auth.updateProfile(current.id, {
    nickname: "新昵称",
    bio: "  新签名  ",
  });
  assert.equal(changed.bio, "新签名");
  const cleared = await auth.updateProfile(current.id, {
    nickname: "新昵称",
    bio: "  ",
    avatarId: null,
  });
  assert.equal(cleared.bio, null);
  assert.equal(cleared.avatarUrl, null);
});

test("资料更新在事务内拒绝注销账号，不能恢复去标识化资料", async () => {
  const { auth, prisma } = fixture();
  await auth.deleteAccount("user-1");
  await assert.rejects(
    () => auth.updateProfile("user-1", { nickname: "恢复", bio: "不能写入" }),
    UnauthorizedException,
  );
  assert.equal(prisma.users.get("user-1")?.nickname, "已注销用户");
  assert.equal(prisma.users.get("user-1")?.bio, null);
});
