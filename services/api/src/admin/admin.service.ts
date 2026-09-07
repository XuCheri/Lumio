import {
  ConflictException,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import type { AdminAccount } from "@prisma/client";
import { Prisma } from "@prisma/client";
import type {
  AdminDashboard,
  AdminLoginInput,
  AdminProfile,
} from "@lumio/shared";
import { createHash, randomBytes } from "node:crypto";
import * as bcrypt from "bcryptjs";

import { PrismaService } from "../prisma/prisma.service";

export const ADMIN_COOKIE = "lumio_admin_session";
export const ADMIN_SESSION_MS = 8 * 60 * 60 * 1000;
export const hashAdminToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export function readAdminToken(cookie: string | undefined): string | undefined {
  const matches = (cookie ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${ADMIN_COOKIE}=`));
  if (matches.length !== 1) return undefined;
  const token = matches[0]!.slice(ADMIN_COOKIE.length + 1);
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : undefined;
}
function profile(account: AdminAccount): AdminProfile {
  return {
    id: account.id,
    username: account.username,
    displayName: account.displayName,
    role: account.role,
  };
}

@Injectable()
export class AdminService {
  private readonly dummyHash = bcrypt.hash(randomBytes(32).toString("hex"), 12);
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async login(input: AdminLoginInput, previousToken?: string) {
    const account = await this.prisma.adminAccount.findUnique({
      where: { username: input.username },
    });
    const valid = await bcrypt.compare(
      input.password,
      account?.passwordHash ?? (await this.dummyHash),
    );
    if (!account || !valid || account.disabledAt) {
      await this.prisma.adminAuditLog.create({
        data: { action: "auth.login_failed", targetId: account?.id },
      });
      throw new UnauthorizedException("账号或密码错误，或账号已停用");
    }
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + ADMIN_SESSION_MS);
    await this.prisma.$transaction(async (tx) => {
      if (previousToken)
        await tx.adminSession.updateMany({
          where: { tokenHash: hashAdminToken(previousToken), revokedAt: null },
          data: { revokedAt: new Date() },
        });
      await tx.adminSession.create({
        data: {
          accountId: account.id,
          tokenHash: hashAdminToken(token),
          expiresAt,
        },
      });
      await tx.adminAuditLog.create({
        data: {
          actorId: account.id,
          action: "auth.login",
          targetId: account.id,
        },
      });
    });
    return { token, profile: profile(account) };
  }

  async authenticate(token: string | undefined): Promise<AdminProfile> {
    if (!token) throw new UnauthorizedException("请登录运营后台");
    const session = await this.prisma.adminSession.findUnique({
      where: { tokenHash: hashAdminToken(token) },
      include: { account: true },
    });
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt.getTime() <= Date.now() ||
      session.account.disabledAt
    ) {
      throw new UnauthorizedException("后台登录已失效，请重新登录");
    }
    return profile(session.account);
  }

  async logout(token?: string): Promise<void> {
    if (!token) return;
    await this.prisma.$transaction(async (tx) => {
      const session = await tx.adminSession.findUnique({
        where: { tokenHash: hashAdminToken(token) },
      });
      if (!session) return;
      const changed = await tx.adminSession.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (changed.count)
        await tx.adminAuditLog.create({
          data: {
            actorId: session.accountId,
            action: "auth.logout",
            targetId: session.accountId,
          },
        });
    });
  }

  async dashboard(): Promise<AdminDashboard> {
    const dayMs = 24 * 60 * 60 * 1000;
    const offset = 8 * 60 * 60 * 1000;
    const start = Math.floor((Date.now() + offset) / dayMs) * dayMs - offset;
    const [totalUsers, activePools, todayDraws, totalEntitlements] =
      await this.prisma.$transaction([
        this.prisma.user.count({ where: { deletedAt: null } }),
        this.prisma.pool.count({
          where: {
            status: { in: ["live", "ending_soon"] },
            versions: { some: { isCurrent: true } },
            OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }],
          },
        }),
        this.prisma.gachaDraw.count({
          where: {
            createdAt: { gte: new Date(start), lt: new Date(start + dayMs) },
          },
        }),
        this.prisma.entitlement.count(),
      ]);
    return {
      day: new Date(start + offset).toISOString().slice(0, 10),
      totalUsers,
      activePools,
      todayDraws,
      totalEntitlements,
    };
  }

  async accounts() {
    const accounts = await this.prisma.adminAccount.findMany({
      orderBy: { createdAt: "asc" },
    });
    return accounts.map((account) => ({
      ...profile(account),
      disabledAt: account.disabledAt?.toISOString() ?? null,
    }));
  }

  /** 首个所有者仅由具备服务器权限的运维命令创建，无公开注册或默认密码。 */
  async bootstrapOwner(input: AdminLoginInput, displayName: string) {
    const passwordHash = await bcrypt.hash(input.password, 12);
    return this.prisma.$transaction(
      async (tx) => {
        if (await tx.adminAccount.count())
          throw new ConflictException(
            "后台账号已初始化，拒绝覆盖或重复创建所有者",
          );
        const account = await tx.adminAccount.create({
          data: {
            username: input.username,
            passwordHash,
            displayName,
            role: "owner",
          },
        });
        await tx.adminAuditLog.create({
          data: {
            actorId: account.id,
            action: "account.bootstrap",
            targetId: account.id,
          },
        });
        return profile(account);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }
}
