import {
  BadRequestException,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { membershipQuota, type MembershipView } from "@lumio/shared";
import { Prisma, type Membership, type MembershipTier } from "@prisma/client";

import { shanghaiDateKey } from "../gacha/gacha.service";
import { PrismaService } from "../prisma/prisma.service";

@Injectable()
export class MembershipService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async getMembership(userId: string): Promise<MembershipView> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { deletedAt: true },
    });
    if (!user || user.deletedAt) {
      throw new UnauthorizedException("用户不存在或已注销");
    }

    const row = await this.prisma.membership.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });
    return this.toView(row);
  }

  async activatePaid(
    userId: string,
    tier: Exclude<MembershipTier, "none">,
    durationDays: number,
    transaction?: Prisma.TransactionClient,
  ): Promise<MembershipView> {
    if (!Number.isSafeInteger(durationDays) || durationDays < 1) {
      throw new BadRequestException("会员时长无效");
    }
    const activate = async (tx: Prisma.TransactionClient) => {
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user || user.deletedAt) {
        throw new UnauthorizedException("用户不存在或已注销");
      }
      await tx.$executeRaw(
        Prisma.sql`INSERT INTO "Membership" ("userId", "updatedAt") VALUES (${userId}, NOW()) ON CONFLICT ("userId") DO NOTHING`,
      );
      await tx.$queryRaw(
        Prisma.sql`SELECT "userId" FROM "Membership" WHERE "userId" = ${userId} FOR UPDATE`,
      );
      const now = new Date();
      const row = await tx.membership.findUniqueOrThrow({ where: { userId } });
      const base = row.expiresAt && row.expiresAt > now ? row.expiresAt : now;
      const expiresAt = new Date(base.getTime() + durationDays * 86_400_000);
      return tx.membership.update({
        where: { userId },
        data: { tier, expiresAt },
      });
    };
    const updated = transaction
      ? await activate(transaction)
      : await this.prisma.$transaction(activate);
    return this.toView(updated);
  }

  private toView(row: Membership): MembershipView {
    const now = new Date();
    const active =
      row.tier !== "none" && row.expiresAt !== null && row.expiresAt > now;
    const tier: MembershipTier = active ? row.tier : "none";
    const dateKey = shanghaiDateKey(now);
    const used = active && row.dailyDate === dateKey ? row.dailyUsed : 0;
    const { dailyFreeTotal } = membershipQuota(tier, active);
    return {
      tier,
      expiresAt: active && row.expiresAt ? row.expiresAt.toISOString() : null,
      dailyUsed: used,
      dailyDate: dateKey,
      dailyFreeTotal,
      dailyFreeLeft: Math.max(0, dailyFreeTotal - used),
      isMember: active,
    };
  }
}
