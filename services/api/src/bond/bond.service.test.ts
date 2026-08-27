import assert from "node:assert/strict";
import test from "node:test";

import { BadRequestException, ConflictException } from "@nestjs/common";

import { PrismaService } from "../prisma/prisma.service";
import { BondService } from "./bond.service";

type Row = {
  id: string;
  userId: string;
  partnerUserId: string | null;
  type: "couple" | "bestie";
  status: "invited" | "active" | "released";
  code: string;
  anniversary: Date | null;
  createdAt: Date;
  user: { id: string; nickname: string; avatarUrl: string | null };
  partner: { id: string; nickname: string; avatarUrl: string | null } | null;
};

class FakePrisma {
  rows: Row[] = [];

  user = {
    findUnique: async () => ({ deletedAt: null }),
  };

  bond = {
    findFirst: async ({
      where,
    }: {
      where: { OR: Array<{ userId?: string; partnerUserId?: string }> };
    }) => {
      const ids = where.OR.flatMap((clause) => [
        clause.userId,
        clause.partnerUserId,
      ]).filter(Boolean);
      return (
        this.rows.find(
          (row) =>
            (row.status === "invited" || row.status === "active") &&
            (ids.includes(row.userId) ||
              ids.includes(row.partnerUserId ?? "")),
        ) ?? null
      );
    },
    findUnique: async ({ where }: { where: { code: string } }) =>
      this.rows.find((row) => row.code === where.code) ?? null,
    create: async ({ data }: { data: { userId: string; type: "couple" | "bestie"; code: string } }) => {
      const row: Row = {
        id: `bond-${this.rows.length + 1}`,
        userId: data.userId,
        partnerUserId: null,
        type: data.type,
        status: "invited",
        code: data.code,
        anniversary: null,
        createdAt: new Date(),
        user: { id: data.userId, nickname: "发起人", avatarUrl: null },
        partner: null,
      };
      this.rows.push(row);
      return row;
    },
    update: async ({
      where,
      data,
    }: {
      where: { id: string };
      data: Partial<Row>;
    }) => {
      const row = this.rows.find((item) => item.id === where.id);
      if (!row) throw new Error("missing");
      Object.assign(row, data);
      if (data.partnerUserId) {
        row.partner = {
          id: data.partnerUserId,
          nickname: "接受人",
          avatarUrl: null,
        };
      }
      return row;
    },
  };
}

test("邀请生成邀请码，接受后变成 bonded", async () => {
  const fake = new FakePrisma();
  const service = new BondService(fake as unknown as PrismaService);
  const invited = await service.invite("user-a", "couple");
  assert.equal(invited.status, "invited");
  assert.ok(invited.code?.startsWith("LUMIO-"));

  const bonded = await service.accept("user-b", invited.code!);
  assert.equal(bonded.status, "bonded");
  assert.equal(bonded.partner?.id, "user-a");
});

test("不能接受自己的邀请码，已绑定用户不能再邀请", async () => {
  const fake = new FakePrisma();
  const service = new BondService(fake as unknown as PrismaService);
  const invited = await service.invite("user-a", "bestie");
  await assert.rejects(
    () => service.accept("user-a", invited.code!),
    BadRequestException,
  );
  await service.accept("user-b", invited.code!);
  await assert.rejects(() => service.invite("user-a", "couple"), ConflictException);
});
