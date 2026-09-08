import assert from "node:assert/strict";
import test from "node:test";

import { PrismaService } from "../prisma/prisma.service";
import { MembershipService } from "./membership.service";

type MembershipRow = {
  userId: string;
  tier: "none" | "monthly" | "quarterly" | "annual";
  expiresAt: Date | null;
  dailyUsed: number;
  dailyDate: string;
  updatedAt: Date;
};

class FakePrisma {
  $executeRaw = async () => 1;
  $queryRaw = async () => [];
  async $transaction<T>(fn: (tx: FakePrisma) => Promise<T>): Promise<T> {
    return fn(this);
  }
  user = {
    findUnique: async () => ({ deletedAt: null }),
  };
  membership = {
    upsert: async (): Promise<MembershipRow> => ({
      userId: "user-1",
      tier: "annual",
      expiresAt: new Date("2099-01-01T00:00:00.000Z"),
      dailyUsed: 1,
      dailyDate: "2099-01-01",
      updatedAt: new Date("2026-08-27T00:00:00.000Z"),
    }),
    findUniqueOrThrow: async (): Promise<MembershipRow> => ({
      userId: "user-1",
      tier: "none",
      expiresAt: null,
      dailyUsed: 0,
      dailyDate: "",
      updatedAt: new Date("2026-08-27T00:00:00.000Z"),
    }),
    update: async ({
      data,
    }: {
      data: Partial<MembershipRow>;
    }): Promise<MembershipRow> => ({
      userId: "user-1",
      tier: (data.tier as MembershipRow["tier"]) ?? "monthly",
      expiresAt: data.expiresAt ?? new Date("2026-09-26T00:00:00.000Z"),
      dailyUsed: 0,
      dailyDate: "",
      updatedAt: new Date("2026-08-27T00:00:00.000Z"),
    }),
  };
}

test("未到期会员按上海切日计算剩余免费次数", async () => {
  const service = new MembershipService(
    new FakePrisma() as unknown as PrismaService,
  );
  const view = await service.getMembership("user-1");

  assert.equal(view.tier, "annual");
  assert.equal(view.isMember, true);
  assert.equal(view.dailyFreeTotal, 3);
  assert.equal(view.dailyUsed, 0);
  assert.equal(view.dailyFreeLeft, 3);
});

test("过期会员视为未开通", async () => {
  const fake = new FakePrisma();
  fake.membership.upsert = async () => ({
    userId: "user-1",
    tier: "monthly" as const,
    expiresAt: new Date("2020-01-01T00:00:00.000Z"),
    dailyUsed: 9,
    dailyDate: "2020-01-01",
    updatedAt: new Date("2020-01-01T00:00:00.000Z"),
  });
  const view = await new MembershipService(
    fake as unknown as PrismaService,
  ).getMembership("user-1");

  assert.equal(view.tier, "none");
  assert.equal(view.isMember, false);
  assert.equal(view.dailyFreeTotal, 0);
  assert.equal(view.expiresAt, null);
});

test("付费开通写入档位并设置到期时间", async () => {
  const fake = new FakePrisma();
  fake.membership.upsert = async () => ({
    userId: "user-1",
    tier: "none",
    expiresAt: null,
    dailyUsed: 0,
    dailyDate: "",
    updatedAt: new Date("2026-08-27T00:00:00.000Z"),
  });
  const view = await new MembershipService(
    fake as unknown as PrismaService,
  ).activatePaid("user-1", "monthly", 30);
  assert.equal(view.tier, "monthly");
  assert.equal(view.isMember, true);
});
