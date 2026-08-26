import "reflect-metadata";

import assert from "node:assert/strict";
import test from "node:test";

import { type ExecutionContext, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import type { Request } from "express";

import type { PrismaService } from "../prisma/prisma.service";
import { JwtAuthGuard } from "./jwt-auth.guard";

const ACCESS_SECRET = "jwt-auth-guard-test-secret";

type GuardRequest = Request & { userId?: string };
type StoredUser = { id: string; deletedAt: Date | null };

class FakePrisma {
  readonly users = new Map<string, StoredUser>();
  userLookupCount = 0;

  readonly user = {
    findUnique: async ({
      where,
    }: {
      where: { id: string };
      select: { id: true; deletedAt: true };
    }): Promise<StoredUser | null> => {
      this.userLookupCount += 1;
      return this.users.get(where.id) ?? null;
    },
  };
}

function context(authorization: string): {
  ctx: ExecutionContext;
  request: GuardRequest;
} {
  const request = {
    headers: { authorization },
  } as GuardRequest;
  const ctx = {
    switchToHttp: () => ({ getRequest: () => request }),
  } as ExecutionContext;
  return { ctx, request };
}

function fixture(): {
  guard: JwtAuthGuard;
  jwt: JwtService;
  prisma: FakePrisma;
} {
  const jwt = new JwtService({ secret: ACCESS_SECRET });
  const prisma = new FakePrisma();
  return {
    guard: new JwtAuthGuard(jwt, prisma as unknown as PrismaService),
    jwt,
    prisma,
  };
}

test("有效 access token 仅允许仍存在且未注销的用户", async () => {
  const { guard, jwt, prisma } = fixture();
  prisma.users.set("active-user", { id: "active-user", deletedAt: null });
  const token = jwt.sign({ sub: "active-user", typ: "access" });
  const { ctx, request } = context(`Bearer ${token}`);

  assert.equal(await guard.canActivate(ctx), true);
  assert.equal(request.userId, "active-user");
  assert.equal(prisma.userLookupCount, 1);
});

test("已注销用户的旧 access token 立即失效", async () => {
  const { guard, jwt, prisma } = fixture();
  prisma.users.set("deleted-user", {
    id: "deleted-user",
    deletedAt: new Date(),
  });
  const token = jwt.sign({ sub: "deleted-user", typ: "access" });
  const { ctx, request } = context(`Bearer ${token}`);

  await assert.rejects(() => guard.canActivate(ctx), UnauthorizedException);
  assert.equal(request.userId, undefined);
  assert.equal(prisma.userLookupCount, 1);
});

test("用户不存在时拒绝历史 access token", async () => {
  const { guard, jwt, prisma } = fixture();
  const token = jwt.sign({ sub: "missing-user", typ: "access" });
  const { ctx, request } = context(`Bearer ${token}`);

  await assert.rejects(() => guard.canActivate(ctx), UnauthorizedException);
  assert.equal(request.userId, undefined);
  assert.equal(prisma.userLookupCount, 1);
});

test("签名有效的 refresh token 也不能访问业务接口", async () => {
  const { guard, jwt, prisma } = fixture();
  const token = jwt.sign({ sub: "active-user", typ: "refresh" });
  const { ctx, request } = context(`Bearer ${token}`);

  await assert.rejects(() => guard.canActivate(ctx), UnauthorizedException);
  assert.equal(request.userId, undefined);
  assert.equal(prisma.userLookupCount, 0);
});

test("缺少 access 类型声明的历史 token 在查询用户前被拒绝", async () => {
  const { guard, jwt, prisma } = fixture();
  const token = jwt.sign({ sub: "active-user" });
  const { ctx, request } = context(`Bearer ${token}`);

  await assert.rejects(() => guard.canActivate(ctx), UnauthorizedException);
  assert.equal(request.userId, undefined);
  assert.equal(prisma.userLookupCount, 0);
});

test("无效 token 在查询用户前被拒绝", async () => {
  const { guard, prisma } = fixture();
  const { ctx, request } = context("Bearer not-a-valid-jwt");

  await assert.rejects(() => guard.canActivate(ctx), UnauthorizedException);
  assert.equal(request.userId, undefined);
  assert.equal(prisma.userLookupCount, 0);
});
