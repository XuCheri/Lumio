import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const requireApi = createRequire(resolve(root, "services/api/package.json"));
const { PrismaClient } = requireApi("@prisma/client");
const { requireTestDatabaseUrl } = requireApi("./dist/testing/postgres.js");
const { createProfileFixture } = requireApi(
  "./dist/testing/profile-fixture.js",
);
const { createAccountFinanceFixture } = requireApi(
  "./dist/testing/account-finance-fixture.js",
);

/** Separate lifecycle: the finance-only journey never creates render jobs or media. */
export async function createNativeFinanceFixture(apiBase) {
  assert.equal(new URL(apiBase).hostname, "127.0.0.1");
  const prisma = new PrismaClient({
    datasources: {
      db: { url: requireTestDatabaseUrl(process.env.TEST_DATABASE_URL) },
    },
  });
  const accounts = [];
  let finance;
  let closing;
  const cleanup = () =>
    (closing ??= (async () => {
      const errors = [];
      try {
        await finance?.cleanup();
      } catch (error) {
        errors.push(error);
      }
      for (const account of [...accounts].reverse()) {
        try {
          await account.cleanup();
        } catch (error) {
          errors.push(error);
        }
      }
      await prisma.$disconnect();
      if (errors.length)
        throw new AggregateError(
          errors,
          "Native finance fixture cleanup failed",
        );
    })());
  try {
    accounts.push(await createProfileFixture("Native finance owner"));
    accounts.push(await createProfileFixture("Native finance other"));
    const [a, b] = accounts;
    finance = await createAccountFinanceFixture(prisma, a.user.id, {
      ledgerCount: 25,
      orderCount: 25,
    });
    const userIds = accounts.map((account) => account.user.id);
    const snapshot = async () => ({
      wallets: await prisma.wallet.findMany({
        where: { userId: { in: userIds } },
        orderBy: { userId: "asc" },
      }),
      orders: await prisma.order.findMany({
        where: { userId: { in: userIds } },
        include: { payment: true },
        orderBy: { id: "asc" },
      }),
      ledger: await prisma.ledgerEntry.findMany({
        where: { userId: { in: userIds } },
        orderBy: { id: "asc" },
      }),
    });
    const before = await snapshot();
    const accountData = (account) => ({
      id: account.user.id,
      phone: account.user.phone,
      password: account.password,
    });
    return {
      data: {
        apiBase,
        a: accountData(a),
        b: accountData(b),
        finance: {
          ids: finance.ids,
          latestLedgerId: finance.ledger[0].id,
          memberLedgerId: finance.ledger[1].id,
          walletDiamonds: finance.wallet.diamonds,
          memberBalance: finance.ledger[1].balanceDiamonds,
          ledgerCount: finance.ledger.length,
          orderCount: finance.orders.length,
          newestOrderId: finance.orders[0].id,
        },
      },
      async verifyFinance() {
        assert.deepEqual(
          await snapshot(),
          before,
          "Read-only native finance navigation changed wallet/order/payment/ledger data",
        );
        return {
          accounts: userIds.length,
          orders: finance.orders.length,
          ledgerEntries: finance.ledger.length,
          ownerDiamonds: finance.wallet.diamonds,
          otherDiamonds: 0,
          unchanged: true,
        };
      },
      cleanup,
    };
  } catch (error) {
    try {
      await cleanup();
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        "Native finance fixture setup/cleanup failed",
      );
    }
    throw error;
  }
}
