import type { PrismaClient } from "@prisma/client";

/** 只为专用测试库创建可核对的订单和账本；与用户夹具共用清理生命周期。 */
export async function createCustomerFixture(
  prisma: PrismaClient,
  userId: string,
  prefix: string,
) {
  const ids = {
    topup: `${prefix}-topup`,
    member: `${prefix}-member`,
    pending: `${prefix}-pending`,
  };
  const at = new Date();
  const cleanup = async () => {
    await prisma.ledgerEntry.deleteMany({
      where: {
        userId,
        referenceId: { in: [ids.topup, `${ids.member}:bonus`] },
      },
    });
    await prisma.order.deleteMany({
      where: { id: { in: Object.values(ids) } },
    });
  };
  try {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          nickname: `${prefix}-客户`,
          phone: "13800001234",
          lumioNo: `${prefix}-001`,
        },
      });
      await tx.order.create({
        data: {
          id: ids.topup,
          userId,
          kind: "topup",
          skuId: "diamonds_30",
          amountCny: 30,
          status: "fulfilled",
          createdAt: at,
          paidAt: at,
          payment: {
            create: {
              channel: "apple_iap",
              externalId: `${prefix}-channel-transaction`,
              raw: { receipt: "SECRET_TEST_RECEIPT" },
            },
          },
        },
      });
      await tx.order.create({
        data: {
          id: ids.member,
          userId,
          kind: "membership",
          skuId: "test_member",
          amountCny: 98,
          status: "fulfilled",
          createdAt: at,
          paidAt: at,
        },
      });
      await tx.order.create({
        data: {
          id: ids.pending,
          userId,
          kind: "legacy_kind",
          skuId: "legacy_sku",
          amountCny: 6,
          status: "pending",
          createdAt: at,
        },
      });
      const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId } });
      for (const [i, entry] of [
        {
          diamonds: 300,
          title: "订单充值到账",
          referenceType: "order",
          referenceId: ids.topup,
        },
        {
          diamonds: 20,
          title: "会员订单赠钻",
          referenceType: "order_bonus",
          referenceId: `${ids.member}:bonus`,
        },
      ].entries()) {
        await tx.ledgerEntry.create({
          data: {
            ...entry,
            userId,
            kind: "buyer_top_up",
            balanceDiamonds: wallet.diamonds + 300 + (i ? 20 : 0),
            balanceTickets: wallet.gachaTickets,
            idempotencyKey: entry.referenceId,
            createdAt: new Date(at.getTime() + i),
          },
        });
      }
      await tx.wallet.update({
        where: { userId },
        data: { diamonds: { increment: 320 } },
      });
    });
    return { ids, at, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
