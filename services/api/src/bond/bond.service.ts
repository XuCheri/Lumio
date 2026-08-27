import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import type { BondView } from "@lumio/shared";
import type { Bond, RelationshipType, User } from "@prisma/client";
import { randomBytes } from "node:crypto";

import { PrismaService } from "../prisma/prisma.service";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const EMPTY: BondView = {
  status: "none",
  type: null,
  code: null,
  partner: null,
  anniversary: null,
};

type BondRow = Bond & {
  user: Pick<User, "id" | "nickname" | "avatarUrl">;
  partner: Pick<User, "id" | "nickname" | "avatarUrl"> | null;
};

@Injectable()
export class BondService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async getBond(userId: string): Promise<BondView> {
    await this.requireUser(userId);
    const row = await this.findOpenBond(userId);
    return row ? this.toView(row, userId) : EMPTY;
  }

  async invite(userId: string, type: RelationshipType): Promise<BondView> {
    await this.requireUser(userId);
    const existing = await this.findOpenBond(userId);
    if (existing?.status === "active") {
      throw new ConflictException("已有生效中的绑定");
    }
    if (existing && existing.userId !== userId) {
      throw new ConflictException("你有一条待处理的绑定邀请");
    }
    if (existing && existing.status === "invited") {
      const updated = await this.prisma.bond.update({
        where: { id: existing.id },
        data: { type },
        include: { user: true, partner: true },
      });
      return this.toView(updated, userId);
    }

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = this.nextCode();
      try {
        const created = await this.prisma.bond.create({
          data: { userId, type, code, status: "invited" },
          include: { user: true, partner: true },
        });
        return this.toView(created, userId);
      } catch {
        /* unique code collision, retry */
      }
    }
    throw new ConflictException("邀请码生成失败，请重试");
  }

  async accept(userId: string, code: string): Promise<BondView> {
    await this.requireUser(userId);
    const invite = await this.prisma.bond.findUnique({
      where: { code: code.trim().toUpperCase() },
      include: { user: true, partner: true },
    });
    if (!invite || invite.status !== "invited") {
      throw new NotFoundException("邀请码无效或已使用");
    }
    if (invite.userId === userId) {
      throw new BadRequestException("不能绑定自己的邀请码");
    }
    if (await this.findOpenBond(userId)) {
      throw new ConflictException("你已有绑定或待处理邀请");
    }
    const updated = await this.prisma.bond.update({
      where: { id: invite.id },
      data: {
        partnerUserId: userId,
        status: "active",
        anniversary: new Date(),
      },
      include: { user: true, partner: true },
    });
    return this.toView(updated, userId);
  }

  async release(userId: string): Promise<BondView> {
    await this.requireUser(userId);
    const existing = await this.findOpenBond(userId);
    if (!existing || existing.status !== "active") {
      throw new BadRequestException("当前没有生效中的绑定");
    }
    await this.prisma.bond.update({
      where: { id: existing.id },
      data: { status: "released" },
    });
    return EMPTY;
  }

  private async requireUser(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { deletedAt: true },
    });
    if (!user || user.deletedAt) {
      throw new UnauthorizedException("用户不存在或已注销");
    }
  }

  private async findOpenBond(userId: string): Promise<BondRow | null> {
    return this.prisma.bond.findFirst({
      where: {
        status: { in: ["invited", "active"] },
        OR: [{ userId }, { partnerUserId: userId }],
      },
      include: { user: true, partner: true },
      orderBy: { createdAt: "desc" },
    });
  }

  private toView(row: BondRow, viewerId: string): BondView {
    const counterpart =
      row.userId === viewerId ? row.partner : row.user;
    return {
      status: row.status === "active" ? "bonded" : "invited",
      type: row.type,
      code: row.status === "invited" ? row.code : null,
      partner: counterpart
        ? {
            id: counterpart.id,
            nickname: counterpart.nickname,
            avatarUrl: counterpart.avatarUrl,
          }
        : null,
      anniversary: row.anniversary ? row.anniversary.toISOString() : null,
    };
  }

  private nextCode(): string {
    const bytes = randomBytes(6);
    let body = "";
    for (const byte of bytes) {
      body += CODE_ALPHABET[byte % CODE_ALPHABET.length];
    }
    return `LUMIO-${body}`;
  }
}
