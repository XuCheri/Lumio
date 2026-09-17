import { randomUUID } from "node:crypto";
import { type PrismaClient, type OrderStatus } from "@prisma/client";
import { requireTestDatabaseUrl } from "./postgres";

/** Synthetic historical finance records. Call cleanup before deleting the supplied test user. */
export async function createAccountFinanceFixture(
  prisma: PrismaClient,
  userId: string,
  options: { ledgerCount?: number; orderCount?: number } = {},
) {
  const expected = new URL(
    requireTestDatabaseUrl(process.env.TEST_DATABASE_URL),
  ).pathname.slice(1);
  const databases = await prisma.$queryRaw<
    { name: string }[]
  >`SELECT current_database() AS name`;
  if (databases[0]?.name !== expected)
    throw new Error("Finance fixture requires the explicit test database");
  const ledgerCount = options.ledgerCount ?? 125,
    orderCount = options.orderCount ?? 25;
  if (
    ledgerCount < 2 ||
    ledgerCount > 500 ||
    orderCount < 5 ||
    orderCount > 150
  )
    throw new Error("Invalid synthetic fixture size");
  const prefix = `finance-${randomUUID()}`;
  const orderIds = Array.from(
    { length: orderCount },
    (_, i) => `${prefix}-order-${String(i).padStart(3, "0")}`,
  );
  const ledgerIds = Array.from(
    { length: ledgerCount },
    (_, i) => `${prefix}-ledger-${String(i).padStart(3, "0")}`,
  );
  const ids = {
    topup: orderIds[0]!,
    member: orderIds[1]!,
    pending: orderIds[2]!,
    paid: orderIds[3]!,
    unknown: orderIds[4]!,
  };
  const paymentSecrets = {
    externalId: `${prefix}-private-transaction`,
    appAccountToken: randomUUID(),
    raw: `${prefix}-private-receipt`,
  };
  const initialWallet = await prisma.wallet.findUnique({ where: { userId } });
  const cleanup = async () => {
    await prisma.ledgerEntry.deleteMany({
      where: { userId, id: { in: ledgerIds } },
    });
    await prisma.order.deleteMany({ where: { userId, id: { in: orderIds } } });
    if (initialWallet)
      await prisma.wallet.update({
        where: { userId },
        data: {
          diamonds: initialWallet.diamonds,
          gachaTickets: initialWallet.gachaTickets,
          updatedAt: initialWallet.updatedAt,
        },
      });
    else await prisma.wallet.deleteMany({ where: { userId } });
  };
  try {
    await prisma.$transaction(async (tx) => {
      for (let i = 0; i < orderCount; i++) {
        const statuses: OrderStatus[] = [
          "fulfilled",
          "fulfilled",
          "pending",
          "paid",
          "failed",
          "cancelled",
          "refunding",
          "refunded",
        ];
        const status = statuses[i % statuses.length]!;
        const createdAt = new Date(
          Date.UTC(2026, 0, 1, 0, 0, Math.floor(i / 4)),
        );
        await tx.order.create({
          data: {
            id: orderIds[i],
            userId,
            kind: i === 1 ? "membership" : i === 4 ? "legacy_kind" : "topup",
            skuId:
              i === 0
                ? "retired_diamond_pack"
                : i === 1
                  ? "retired_member_plan"
                  : `historical-sku-${i}`,
            amountCny: i === 0 ? 37 : i === 1 ? 98 : 6 + i,
            status,
            createdAt,
            paidAt: ["paid", "fulfilled", "refunding", "refunded"].includes(
              status,
            )
              ? new Date(createdAt.getTime() + 1000)
              : null,
            ...(i === 0
              ? {
                  payment: {
                    create: {
                      channel: "apple_iap",
                      externalId: paymentSecrets.externalId,
                      appAccountToken: paymentSecrets.appAccountToken,
                      raw: { receipt: paymentSecrets.raw },
                    },
                  },
                }
              : i === 4
                ? { payment: { create: { channel: "legacy_channel" } } }
                : {}),
          },
        });
      }
      let diamonds = initialWallet?.diamonds ?? 0;
      const tickets = initialWallet?.gachaTickets ?? 0;
      for (let i = 0; i < ledgerCount; i++) {
        const topup = i === ledgerCount - 1,
          member = i === ledgerCount - 2;
        const delta = topup ? 330 : member ? 20 : 1;
        diamonds += delta;
        await tx.ledgerEntry.create({
          data: {
            id: ledgerIds[i],
            userId,
            kind: "buyer_top_up",
            title: topup
              ? "历史充值到账"
              : member
                ? "历史会员赠钻"
                : `历史流水 ${i + 1}`,
            diamonds: delta,
            tickets: 0,
            balanceDiamonds: diamonds,
            balanceTickets: tickets,
            referenceType: topup
              ? "order"
              : member
                ? "order_bonus"
                : "fixture_adjustment",
            referenceId: topup
              ? ids.topup
              : member
                ? `${ids.member}:bonus`
                : `${prefix}-${i}`,
            idempotencyKey: ledgerIds[i]!,
            createdAt: new Date(Date.UTC(2026, 0, 2, 0, 0, Math.floor(i / 4))),
          },
        });
      }
      await tx.wallet.upsert({
        where: { userId },
        create: { userId, diamonds, gachaTickets: tickets },
        update: { diamonds, gachaTickets: tickets },
      });
    });
    const orders = await prisma.order.findMany({
      where: { id: { in: orderIds } },
      include: { payment: { select: { channel: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    const ledger = await prisma.ledgerEntry.findMany({
      where: { id: { in: ledgerIds } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    return {
      ids,
      orderIds,
      ledgerIds,
      orders,
      ledger,
      wallet,
      paymentSecrets,
      cleanup,
    };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
