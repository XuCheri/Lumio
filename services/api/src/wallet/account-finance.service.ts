import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import {
  OwnOrderQuery,
  type OwnOrderDetail,
  type OwnOrderPage,
  type OwnOrderSummary,
} from "@lumio/shared";
import { PrismaService } from "../prisma/prisma.service";
import {
  financeQuery,
  financeRead,
  olderThan,
  readAccountLedger,
} from "./account-finance.read";

const orderSelect = {
  id: true,
  kind: true,
  skuId: true,
  amountCny: true,
  status: true,
  createdAt: true,
  paidAt: true,
  payment: { select: { channel: true } },
} satisfies Prisma.OrderSelect;
type Order = Prisma.OrderGetPayload<{ select: typeof orderSelect }>;
function view(row: Order): OwnOrderSummary {
  return {
    id: row.id,
    kind: row.kind,
    skuId: row.skuId,
    amountCny: row.amountCny,
    status: row.status,
    channel: row.payment?.channel ?? null,
    createdAt: row.createdAt.toISOString(),
    paidAt: row.paidAt?.toISOString() ?? null,
  };
}
@Injectable()
export class AccountFinanceService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}
  async list(userId: string, value: unknown): Promise<OwnOrderPage> {
    const parsed = OwnOrderQuery.safeParse(value);
    if (!parsed.success) throw new BadRequestException("订单查询参数无效");
    const query = parsed.data;
    return financeRead(this.prisma, userId, async (tx) => {
      const anchor = query.cursor
        ? await tx.order.findFirst({
            where: { id: query.cursor, userId },
            select: { id: true, createdAt: true },
          })
        : null;
      if (query.cursor && !anchor)
        throw new BadRequestException("分页游标无效");
      const rows = await tx.order.findMany({
        where: {
          userId,
          ...(query.status ? { status: query.status } : {}),
          ...(anchor ? olderThan(anchor) : {}),
        },
        select: orderSelect,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: query.limit + 1,
      });
      const visible = rows.slice(0, query.limit);
      return {
        items: visible.map(view),
        nextCursor: rows.length > query.limit ? visible.at(-1)!.id : null,
      };
    });
  }
  async detail(
    userId: string,
    id: string,
    value: unknown,
  ): Promise<OwnOrderDetail> {
    const query = financeQuery(value);
    return financeRead(this.prisma, userId, async (tx) => {
      const order = await tx.order.findFirst({
        where: { id, userId },
        select: orderSelect,
      });
      if (!order) throw new NotFoundException("订单不存在");
      return {
        order: view(order),
        ledger: await readAccountLedger(tx, userId, query, id),
      };
    });
  }
}
