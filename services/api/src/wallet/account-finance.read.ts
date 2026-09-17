import { BadRequestException, UnauthorizedException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AccountFinanceQuery } from "@lumio/shared";
import { PrismaService } from "../prisma/prisma.service";
import { mapLedgerEntry } from "./wallet.mapper";

export const ledgerSelect = {
  id: true,
  kind: true,
  title: true,
  diamonds: true,
  tickets: true,
  balanceDiamonds: true,
  balanceTickets: true,
  createdAt: true,
  referenceType: true,
  referenceId: true,
} satisfies Prisma.LedgerEntrySelect;
export function financeQuery(value: unknown): AccountFinanceQuery {
  const parsed = AccountFinanceQuery.safeParse(value);
  if (!parsed.success) throw new BadRequestException("分页参数无效");
  return parsed.data;
}
export function olderThan(anchor: { id: string; createdAt: Date }) {
  return {
    OR: [
      { createdAt: { lt: anchor.createdAt } },
      { createdAt: anchor.createdAt, id: { lt: anchor.id } },
    ],
  };
}
export function orderLedgerWhere(
  orderId: string,
): Prisma.LedgerEntryWhereInput {
  return {
    OR: [
      { referenceType: "order", referenceId: orderId },
      { referenceType: "order_bonus", referenceId: `${orderId}:bonus` },
    ],
  };
}
function candidateOrder(entry: {
  referenceType: string;
  referenceId: string;
}): string | null {
  if (entry.referenceType === "order") return entry.referenceId || null;
  if (
    entry.referenceType === "order_bonus" &&
    entry.referenceId.endsWith(":bonus")
  )
    return entry.referenceId.slice(0, -6) || null;
  return null;
}
/** A repeatable snapshot joins order/payment/ledger without constructing historical SKU data. */
export async function financeRead<T>(
  prisma: PrismaService,
  userId: string,
  read: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  const requireUser = async (db: Pick<Prisma.TransactionClient, "user">) => {
    const user = await db.user.findUnique({
      where: { id: userId },
      select: { deletedAt: true },
    });
    if (!user || user.deletedAt)
      throw new UnauthorizedException("用户不存在或已注销");
  };
  const result = await prisma.$transaction(
    async (tx) => {
      await requireUser(tx);
      return read(tx);
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
  // Deletion after the snapshot began must also revoke an already-started read.
  await requireUser(prisma);
  return result;
}
export async function readAccountLedger(
  tx: Prisma.TransactionClient,
  userId: string,
  query: AccountFinanceQuery,
  orderId?: string,
) {
  const scope: Prisma.LedgerEntryWhereInput = {
    userId,
    ...(orderId ? orderLedgerWhere(orderId) : {}),
  };
  const anchor = query.cursor
    ? await tx.ledgerEntry.findFirst({
        where: { AND: [scope, { id: query.cursor }] },
        select: { id: true, createdAt: true },
      })
    : null;
  if (query.cursor && !anchor) throw new BadRequestException("分页游标无效");
  const rows = await tx.ledgerEntry.findMany({
    where: { AND: [scope, ...(anchor ? [olderThan(anchor)] : [])] },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: query.limit + 1,
    select: ledgerSelect,
  });
  const visible = rows.slice(0, query.limit);
  const candidates = [
    ...new Set(visible.map(candidateOrder).filter((id): id is string => !!id)),
  ];
  const owned = new Set(
    candidates.length
      ? (
          await tx.order.findMany({
            where: { userId, id: { in: candidates } },
            select: { id: true },
          })
        ).map((row) => row.id)
      : [],
  );
  return {
    items: visible.map((entry) => {
      const id = candidateOrder(entry);
      return mapLedgerEntry(entry, id && owned.has(id) ? id : null);
    }),
    nextCursor: rows.length > query.limit ? visible.at(-1)!.id : null,
  };
}
