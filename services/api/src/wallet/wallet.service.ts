import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";

import { PrismaService } from "../prisma/prisma.service";
import type { LedgerPageDto, WalletDto } from "./dto";
import {
  mapLedgerEntry,
  mapWallet,
  type LedgerRecord,
  type WalletRecord,
} from "./wallet.mapper";

const DEV_GRANT_MAX = 10_000;

@Injectable()
export class WalletService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ConfigService) private readonly config: ConfigService,
  ) {}

  async getWallet(userId: string): Promise<WalletDto> {
    const wallet = await this.prisma.wallet.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });
    return mapWallet(wallet as WalletRecord);
  }

  async getLedger(
    userId: string,
    requestedLimit = 20,
    cursor?: string,
  ): Promise<LedgerPageDto> {
    const limit = Number.isInteger(requestedLimit)
      ? Math.min(100, Math.max(1, requestedLimit))
      : 20;
    const rows = await this.prisma.ledgerEntry.findMany({
      where: { userId },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    const hasMore = rows.length > limit;
    const visible = (hasMore ? rows.slice(0, limit) : rows) as LedgerRecord[];

    return {
      items: visible.map(mapLedgerEntry),
      nextCursor: hasMore ? (visible.at(-1)?.id ?? null) : null,
    };
  }

  /**
   * 开发联调用入账。正式支付接入前禁止在生产环境调用。
   * 每次点击生成新幂等键，避免把「再充一次」误当成重放。
   */
  async grantDiamonds(
    userId: string,
    diamonds: number,
    title = "钻石充值（开发到账）",
  ): Promise<WalletDto> {
    if (this.config.get<string>("NODE_ENV") === "production") {
      throw new ForbiddenException("支付尚未接入");
    }
    if (
      !Number.isSafeInteger(diamonds) ||
      diamonds < 1 ||
      diamonds > DEV_GRANT_MAX
    ) {
      throw new BadRequestException("充值数量无效");
    }

    return this.creditDiamonds(
      userId,
      diamonds,
      title,
      "dev_grant",
      randomUUID(),
    );
  }

  /** 已验签订单入账。幂等键用订单 ID，重复履约不会加两次钻。 */
  async creditDiamonds(
    userId: string,
    diamonds: number,
    title: string,
    referenceType: string,
    referenceId: string,
    transaction?: Prisma.TransactionClient,
  ): Promise<WalletDto> {
    if (!Number.isSafeInteger(diamonds) || diamonds < 1) {
      throw new BadRequestException("入账数量无效");
    }

    const credit = async (tx: Prisma.TransactionClient) => {
      await this.lockForUpdate(tx, userId);
      const existing = await tx.ledgerEntry.findFirst({
        where: { userId, referenceType, idempotencyKey: referenceId },
      });
      if (existing) {
        if (
          existing.diamonds !== diamonds ||
          existing.referenceId !== referenceId
        ) {
          throw new ConflictException("入账幂等键已用于不同的权益");
        }
        const next = await tx.wallet.findUniqueOrThrow({ where: { userId } });
        return next;
      }
      await tx.wallet.upsert({
        where: { userId },
        create: { userId, diamonds },
        update: { diamonds: { increment: diamonds } },
      });
      const next = await tx.wallet.findUniqueOrThrow({ where: { userId } });
      await tx.ledgerEntry.create({
        data: {
          userId,
          kind: "buyer_top_up",
          title,
          diamonds,
          tickets: 0,
          balanceDiamonds: next.diamonds,
          balanceTickets: next.gachaTickets,
          referenceType,
          referenceId,
          idempotencyKey: referenceId,
        },
      });
      return next;
    };
    const wallet = transaction
      ? await credit(transaction)
      : await this.prisma.$transaction(credit);

    return mapWallet(wallet as WalletRecord);
  }

  /** 与抽取保持钱包→会员的锁顺序；首次入账也必须先创建可锁定的行。 */
  async lockForUpdate(
    tx: Prisma.TransactionClient,
    userId: string,
  ): Promise<void> {
    await tx.$executeRaw(
      Prisma.sql`INSERT INTO "Wallet" ("userId", "updatedAt") VALUES (${userId}, NOW()) ON CONFLICT ("userId") DO NOTHING`,
    );
    await tx.$queryRaw(
      Prisma.sql`SELECT "userId" FROM "Wallet" WHERE "userId" = ${userId} FOR UPDATE`,
    );
  }
}
