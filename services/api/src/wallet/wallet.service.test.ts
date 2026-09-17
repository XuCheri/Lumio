import assert from "node:assert/strict";
import test from "node:test";

import { ConfigService } from "@nestjs/config";
import { LedgerEntryView } from "@lumio/shared";

import { PrismaService } from "../prisma/prisma.service";
import { WalletService } from "./wallet.service";
import { ledgerSelect } from "./account-finance.read";

function config(nodeEnv = "development"): ConfigService {
  return {
    get: (key: string) => (key === "NODE_ENV" ? nodeEnv : undefined),
  } as ConfigService;
}

class FakePrisma {
  walletUpsertArgs: unknown;
  ledgerFindArgs: unknown;
  ledgerAnchorArgs: unknown;
  anchor: { id: string; createdAt: Date } | null = {
    id: "ledger-previous",
    createdAt: new Date("2026-08-18T04:00:00.000Z"),
  };
  readonly user = { findUnique: async () => ({ deletedAt: null }) };
  readonly order = { findMany: async () => [] };
  async $transaction<T>(fn: (tx: FakePrisma) => Promise<T>): Promise<T> {
    return fn(this);
  }

  readonly wallet = {
    upsert: async (args: unknown) => {
      this.walletUpsertArgs = args;
      return {
        userId: "user-1",
        diamonds: 12,
        gachaTickets: 3,
        updatedAt: new Date("2026-08-18T01:00:00.000Z"),
      };
    },
  };

  readonly ledgerEntry = {
    findFirst: async (args: unknown) => {
      this.ledgerAnchorArgs = args;
      return this.anchor;
    },
    findMany: async (args: unknown) => {
      this.ledgerFindArgs = args;
      return [
        {
          id: "ledger-3",
          kind: "buyer_top_up",
          title: "充值",
          diamonds: 30,
          tickets: 0,
          balanceDiamonds: 123,
          balanceTickets: 4,
          referenceType: "gacha",
          referenceId: "draw",
          createdAt: new Date("2026-08-18T03:00:00.000Z"),
        },
        {
          id: "ledger-2",
          kind: "gacha_draw_debit",
          title: "扭蛋",
          diamonds: -12,
          tickets: 0,
          balanceDiamonds: 123,
          balanceTickets: 4,
          referenceType: "gacha",
          referenceId: "draw",
          createdAt: new Date("2026-08-18T02:00:00.000Z"),
        },
        {
          id: "ledger-1",
          kind: "gacha_draw_debit",
          title: "扭蛋",
          diamonds: -9,
          tickets: 0,
          balanceDiamonds: 123,
          balanceTickets: 4,
          referenceType: "gacha",
          referenceId: "draw",
          createdAt: new Date("2026-08-18T01:00:00.000Z"),
        },
      ];
    },
  };
}

test("钱包 service 在记录缺失时使用 upsert 安全初始化", async () => {
  const fake = new FakePrisma();
  const service = new WalletService(fake as unknown as PrismaService, config());
  const wallet = await service.getWallet("user-1");

  assert.deepEqual(fake.walletUpsertArgs, {
    where: { userId: "user-1" },
    create: { userId: "user-1" },
    update: {},
  });
  assert.deepEqual(wallet, {
    userId: "user-1",
    diamonds: 12,
    gachaTickets: 3,
    balanceCny: 0,
    updatedAt: "2026-08-18T01:00:00.000Z",
  });
});

test("账本 service 使用 limit + 1 生成稳定游标分页", async () => {
  const fake = new FakePrisma();
  const service = new WalletService(fake as unknown as PrismaService, config());
  const page = await service.getLedger("user-1", 2, "ledger-previous");

  assert.equal(page.items.length, 2);
  assert.equal(page.nextCursor, "ledger-2");
  assert.equal(LedgerEntryView.safeParse(page.items[0]).success, true);
  assert.equal(page.items[0]!.balanceDiamonds, 123);
  assert.equal(page.items[0]!.orderId, null);
  assert.deepEqual(fake.ledgerAnchorArgs, {
    where: { AND: [{ userId: "user-1" }, { id: "ledger-previous" }] },
    select: { id: true, createdAt: true },
  });
  assert.deepEqual(fake.ledgerFindArgs, {
    where: {
      AND: [
        { userId: "user-1" },
        {
          OR: [
            { createdAt: { lt: fake.anchor!.createdAt } },
            {
              createdAt: fake.anchor!.createdAt,
              id: { lt: "ledger-previous" },
            },
          ],
        },
      ],
    },
    take: 3,
    select: ledgerSelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
});

test("账本拒绝非本人或未知游标，不运行不受约束的全局分页", async () => {
  const fake = new FakePrisma();
  fake.anchor = null;
  const service = new WalletService(fake as unknown as PrismaService, config());
  await assert.rejects(
    () => service.getLedger("user-1", 2, "foreign"),
    /分页游标无效/,
  );
  assert.equal(fake.ledgerFindArgs, undefined);
  for (const invalid of [0, 101, 1.2])
    await assert.rejects(
      () => service.getLedger("user-1", invalid),
      /分页参数无效/,
    );
});

class GrantPrisma {
  readonly $executeRaw = async () => 1;
  createdLedger: unknown;
  incremented = false;

  readonly $queryRaw = async () => [{ userId: "user-1" }];

  readonly wallet = {
    upsert: async () => {
      this.incremented = true;
      return {
        userId: "user-1",
        diamonds: 330,
        gachaTickets: 1,
        updatedAt: new Date("2026-08-18T04:00:00.000Z"),
      };
    },
    findUniqueOrThrow: async () => ({
      userId: "user-1",
      diamonds: 330,
      gachaTickets: 1,
      updatedAt: new Date("2026-08-18T04:00:00.000Z"),
    }),
  };

  readonly ledgerEntry = {
    findFirst: async () => null,
    create: async (args: { data: unknown }) => {
      this.createdLedger = args.data;
      return args.data;
    },
  };

  async $transaction<T>(fn: (tx: GrantPrisma) => Promise<T>): Promise<T> {
    return fn(this);
  }
}

test("开发入账写入钻石并落 buyer_top_up 账本", async () => {
  const fake = new GrantPrisma();
  const service = new WalletService(fake as unknown as PrismaService, config());
  const wallet = await service.grantDiamonds(
    "user-1",
    330,
    "充值 ¥30（开发到账）",
  );

  assert.equal(fake.incremented, true);
  assert.equal(wallet.diamonds, 330);
  const ledger = fake.createdLedger as {
    kind: string;
    diamonds: number;
    title: string;
    referenceType: string;
  };
  assert.equal(ledger.kind, "buyer_top_up");
  assert.equal(ledger.diamonds, 330);
  assert.equal(ledger.title, "充值 ¥30（开发到账）");
  assert.equal(ledger.referenceType, "dev_grant");
});

test("生产环境拒绝开发入账", async () => {
  const fake = new GrantPrisma();
  const service = new WalletService(
    fake as unknown as PrismaService,
    config("production"),
  );
  await assert.rejects(
    () => service.grantDiamonds("user-1", 60, "充值"),
    /支付尚未接入/,
  );
  assert.equal(fake.incremented, false);
});
