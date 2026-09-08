import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type {
  CustomerAsset,
  CustomerDetail,
  CustomerLedger,
  CustomerOrder,
  CustomerOrderDetail,
  CustomerPage,
  CustomerSummary,
} from "@lumio/shared";
import { PrismaService } from "../prisma/prisma.service";
import {
  CustomerDateQueryDto,
  CustomerLedgerQueryDto,
  CustomerOrderQueryDto,
  CustomerPageQueryDto,
  CustomerQueryDto,
} from "./customer.dto";

// 显式投影：用户密码、登录身份和支付原始回执不进入后台查询响应。
const userSelect = {
  id: true,
  nickname: true,
  lumioNo: true,
  phone: true,
  createdAt: true,
  deletedAt: true,
} satisfies Prisma.UserSelect;
const orderSelect = {
  id: true,
  userId: true,
  kind: true,
  skuId: true,
  amountCny: true,
  status: true,
  createdAt: true,
  paidAt: true,
  payment: { select: { channel: true } },
} satisfies Prisma.OrderSelect;
type UserRow = Prisma.UserGetPayload<{ select: typeof userSelect }>;
type OrderRow = Prisma.OrderGetPayload<{ select: typeof orderSelect }>;
const userView = (row: UserRow): CustomerSummary => ({
  id: row.id,
  nickname: row.nickname,
  lumioNo: row.lumioNo,
  maskedPhone: row.phone
    ? /^(?:\+86)?1\d{10}$/.test(row.phone)
      ? row.phone.replace(/(\d{3})\d{4}(\d{4})$/, "$1****$2")
      : "***"
    : null,
  createdAt: row.createdAt.toISOString(),
  deletedAt: row.deletedAt?.toISOString() ?? null,
});
const orderView = ({
  payment,
  createdAt,
  paidAt,
  ...row
}: OrderRow): CustomerOrder => ({
  ...row,
  channel: payment?.channel ?? null,
  createdAt: createdAt.toISOString(),
  paidAt: paidAt?.toISOString() ?? null,
});
const pageArgs = (query: CustomerPageQueryDto) => ({
  skip: (query.page - 1) * query.pageSize,
  take: query.pageSize,
});
const page = <T>(
  items: T[],
  total: number,
  query: CustomerPageQueryDto,
): CustomerPage<T> => ({
  items,
  total,
  page: query.page,
  pageSize: query.pageSize,
});
const dateWhere = ({ from, to }: CustomerDateQueryDto) => {
  if (from && to && new Date(from) > new Date(to))
    throw new BadRequestException("开始时间不能晚于结束时间");
  return {
    ...(from ? { gte: new Date(from) } : {}),
    ...(to ? { lte: new Date(to) } : {}),
  };
};
const orderReference = (orderId: string): Prisma.LedgerEntryWhereInput => ({
  OR: [
    { referenceType: "order", referenceId: orderId },
    { referenceType: "order_bonus", referenceId: `${orderId}:bonus` },
  ],
});
const referencedOrderId = (row: {
  referenceType: string;
  referenceId: string;
}) =>
  row.referenceType === "order"
    ? row.referenceId
    : row.referenceType === "order_bonus" && row.referenceId.endsWith(":bonus")
      ? row.referenceId.slice(0, -6)
      : null;
const snapshot = {
  isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
};

@Injectable()
export class CustomerService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}
  async list(query: CustomerQueryDto): Promise<CustomerPage<CustomerSummary>> {
    const q = query.q;
    const where: Prisma.UserWhereInput = {
      ...(query.status
        ? { deletedAt: query.status === "deleted" ? { not: null } : null }
        : {}),
      ...(q
        ? {
            OR: [
              { id: q },
              { lumioNo: q },
              {
                nickname: {
                  contains: q.replace(/[\\%_]/g, "\\$&"),
                  mode: "insensitive",
                },
              },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction(
      [
        this.prisma.user.findMany({
          where,
          select: userSelect,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          ...pageArgs(query),
        }),
        this.prisma.user.count({ where }),
      ],
      snapshot,
    );
    return page(rows.map(userView), total, query);
  }
  async get(id: string): Promise<CustomerDetail> {
    // 同一快照返回余额、计数与资料；缺少 Wallet 时不执行 App 端的 upsert。
    const row = await this.prisma.$transaction(
      (tx) =>
        tx.user.findUnique({
          where: { id },
          select: {
            ...userSelect,
            wallet: {
              select: { diamonds: true, gachaTickets: true, updatedAt: true },
            },
            membership: { select: { tier: true, expiresAt: true } },
            _count: {
              select: { orders: true, ledger: true, entitlements: true },
            },
          },
        }),
      snapshot,
    );
    if (!row) throw new NotFoundException("用户不存在");
    return {
      ...userView(row),
      wallet: row.wallet
        ? { ...row.wallet, updatedAt: row.wallet.updatedAt.toISOString() }
        : null,
      membership: row.membership
        ? {
            ...row.membership,
            expiresAt: row.membership.expiresAt?.toISOString() ?? null,
          }
        : null,
      orderCount: row._count.orders,
      ledgerCount: row._count.ledger,
      assetCount: row._count.entitlements,
    };
  }
  private async requireUser(tx: Prisma.TransactionClient, id: string) {
    if (!(await tx.user.findUnique({ where: { id }, select: { id: true } })))
      throw new NotFoundException("用户不存在");
  }
  async orders(
    query: CustomerOrderQueryDto,
  ): Promise<CustomerPage<CustomerOrder>> {
    const where: Prisma.OrderWhereInput = {
      ...(query.q ? { id: query.q } : {}),
      ...(query.userId ? { userId: query.userId } : {}),
      status: query.status,
      createdAt: dateWhere(query),
    };
    return this.prisma.$transaction(async (tx) => {
      if (query.userId) await this.requireUser(tx, query.userId);
      const rows = await tx.order.findMany({
        where,
        select: orderSelect,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        ...pageArgs(query),
      });
      return page(rows.map(orderView), await tx.order.count({ where }), query);
    }, snapshot);
  }
  async order(id: string): Promise<CustomerOrderDetail> {
    const row = await this.prisma.order.findUnique({
      where: { id },
      select: {
        ...orderSelect,
        user: { select: userSelect },
        payment: {
          select: { channel: true, externalId: true, createdAt: true },
        },
      },
    });
    if (!row) throw new NotFoundException("订单不存在");
    const { user, ...order } = row;
    return {
      ...orderView(order),
      user: userView(user),
      externalId: row.payment?.externalId ?? null,
      paymentCreatedAt: row.payment?.createdAt.toISOString() ?? null,
    };
  }
  async ledger(
    userId: string,
    query: CustomerLedgerQueryDto,
  ): Promise<CustomerPage<CustomerLedger>> {
    const where: Prisma.LedgerEntryWhereInput = {
      userId,
      kind: query.kind,
      createdAt: dateWhere(query),
      ...(query.orderId ? orderReference(query.orderId) : {}),
    };
    return this.prisma.$transaction(async (tx) => {
      await this.requireUser(tx, userId);
      if (
        query.orderId &&
        !(await tx.order.findFirst({
          where: { id: query.orderId, userId },
          select: { id: true },
        }))
      )
        throw new NotFoundException("该用户的订单不存在");
      const rows = await tx.ledgerEntry.findMany({
        where,
        select: {
          id: true,
          kind: true,
          title: true,
          diamonds: true,
          tickets: true,
          balanceDiamonds: true,
          balanceTickets: true,
          referenceType: true,
          referenceId: true,
          createdAt: true,
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        ...pageArgs(query),
      });
      // 只有真实存在且属于当前用户的订单才可钻取，旧数据不能串到其他用户。
      const ids = rows.flatMap((row) =>
        referencedOrderId(row) ? [referencedOrderId(row)!] : [],
      );
      const linked = new Set(
        (
          await tx.order.findMany({
            where: { userId, id: { in: ids } },
            select: { id: true },
          })
        ).map((row) => row.id),
      );
      return page(
        rows.map((row) => ({
          ...row,
          createdAt: row.createdAt.toISOString(),
          linkedOrderId: linked.has(referencedOrderId(row) ?? "")
            ? referencedOrderId(row)
            : null,
        })),
        await tx.ledgerEntry.count({ where }),
        query,
      );
    }, snapshot);
  }
  async assets(
    userId: string,
    query: CustomerPageQueryDto,
  ): Promise<CustomerPage<CustomerAsset>> {
    return this.prisma.$transaction(async (tx) => {
      await this.requireUser(tx, userId);
      const rows = await tx.entitlement.findMany({
        where: { userId },
        select: {
          id: true,
          productId: true,
          title: true,
          status: true,
          kind: true,
          traceId: true,
          acquiredAt: true,
          expiresAt: true,
          remainingUses: true,
        },
        orderBy: [{ acquiredAt: "desc" }, { id: "desc" }],
        ...pageArgs(query),
      });
      return page(
        rows.map((row) => ({
          ...row,
          acquiredAt: row.acquiredAt.toISOString(),
          expiresAt: row.expiresAt?.toISOString() ?? null,
        })),
        await tx.entitlement.count({ where: { userId } }),
        query,
      );
    }, snapshot);
  }
}
