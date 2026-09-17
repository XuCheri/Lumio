import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import type { Prisma, User } from "@prisma/client";
import type { AuthSession, AuthUser, OtpScene } from "@lumio/shared";
import * as bcrypt from "bcryptjs";
import { createHash, randomUUID } from "node:crypto";

import { PrismaService } from "../prisma/prisma.service";
import { OtpStore } from "./otp.store";
import { SmsDeliveryUncertainException, SmsService } from "./sms.service";
import { ProfileService } from "./profile.service";

/** @deprecated 新代码请直接使用 shared 的 AuthUser。 */
export type PublicUser = AuthUser;
/** @deprecated 新代码请直接使用 shared 的 AuthSession。 */
export type AuthResult = AuthSession;

const ACCESS_TOKEN_TTL = "15m";
const REFRESH_TOKEN_TTL = "30d";
const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1_000;

type TokenPair = {
  accessToken: string;
  refreshToken: string;
};

type IssuedTokenPair = TokenPair & {
  session: {
    id: string;
    tokenHash: string;
    expiresAt: Date;
  };
};

type RefreshPayload = {
  sub: string;
  typ: "refresh";
  sid: string;
  jti?: string;
};

type AccessPayload = {
  sub: string;
  typ: "access";
};

@Injectable()
export class AuthService {
  private readonly accessSecret: string;
  private readonly refreshSecret: string;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(JwtService) private readonly jwt: JwtService,
    @Inject(OtpStore) private readonly otp: OtpStore,
    @Inject(SmsService) private readonly sms: SmsService,
    @Inject(ConfigService) config: ConfigService,
    @Inject(ProfileService) private readonly profiles: ProfileService,
  ) {
    this.accessSecret = config.getOrThrow<string>("JWT_ACCESS_SECRET");
    this.refreshSecret = config.getOrThrow<string>("JWT_REFRESH_SECRET");
  }

  private toPublic(u: User): AuthUser {
    return {
      id: u.id,
      phone: u.phone,
      nickname: u.nickname,
      avatarUrl: u.avatarUrl,
      bio: u.bio,
      level: u.level,
      ageVerified: u.ageVerified,
      isCreator: u.isCreator,
    };
  }

  private hashToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  private issueTokens(userId: string): IssuedTokenPair {
    const sessionId = randomUUID();
    const refreshToken = this.jwt.sign(
      {
        sub: userId,
        typ: "refresh",
        sid: sessionId,
        jti: randomUUID(),
      } satisfies RefreshPayload,
      { secret: this.refreshSecret, expiresIn: REFRESH_TOKEN_TTL },
    );

    return {
      accessToken: this.jwt.sign(
        { sub: userId, typ: "access" } satisfies AccessPayload,
        { secret: this.accessSecret, expiresIn: ACCESS_TOKEN_TTL },
      ),
      refreshToken,
      session: {
        id: sessionId,
        tokenHash: this.hashToken(refreshToken),
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
      },
    };
  }

  private async result(
    u: User,
    tx: Prisma.TransactionClient,
  ): Promise<AuthSession> {
    if (u.deletedAt) throw new UnauthorizedException("用户已注销");
    const issued = this.issueTokens(u.id);
    await tx.refreshSession.create({
      data: {
        ...issued.session,
        userId: u.id,
      },
    });

    return {
      user: this.toPublic(u),
      accessToken: issued.accessToken,
      refreshToken: issued.refreshToken,
    };
  }

  private verifyRefreshToken(refreshToken: string): RefreshPayload {
    try {
      const payload = this.jwt.verify<Partial<RefreshPayload>>(refreshToken, {
        secret: this.refreshSecret,
      });
      if (
        payload.typ !== "refresh" ||
        typeof payload.sub !== "string" ||
        payload.sub.length === 0 ||
        typeof payload.sid !== "string" ||
        payload.sid.length === 0
      ) {
        throw new Error("invalid refresh payload");
      }

      return payload as RefreshPayload;
    } catch {
      throw new UnauthorizedException("刷新令牌无效");
    }
  }

  async sendOtp(
    phone: string,
    scene: OtpScene,
  ): Promise<{ sent: true; devCode?: string }> {
    const { code, generation } = await this.otp.issueDispatch(phone, scene);
    try {
      const result = await this.sms.send(phone, code, scene);
      return result.devCode
        ? { sent: true, devCode: result.devCode }
        : { sent: true };
    } catch (error) {
      // A timeout may mean the provider accepted the SMS. Preserve its usable
      // challenge and resend cooldown instead of issuing a conflicting new code.
      if (!(error instanceof SmsDeliveryUncertainException))
        await this.otp.discard(phone, scene, generation);
      throw error;
    }
  }

  async register(
    phone: string,
    code: string,
    password: string,
    nickname?: string,
  ): Promise<AuthSession> {
    const outcome = await this.otp.consume(
      phone,
      "register",
      code,
      async (tx) => {
        const existing = await tx.user.findUnique({ where: { phone } });
        if (existing) throw new ConflictException("该手机号已注册");
        const passwordHash = await bcrypt.hash(password, 10);
        const user = await tx.user.create({
          data: {
            phone,
            passwordHash,
            nickname: nickname?.trim() || `旅人${phone.slice(-4)}`,
            wallet: { create: {} },
            membership: { create: {} },
          },
        });
        return this.result(user, tx);
      },
    );
    if (!outcome.valid) throw new UnauthorizedException("验证码错误或已过期");
    return outcome.value;
  }

  private async lockUser(
    tx: Prisma.TransactionClient,
    userId: string,
  ): Promise<void> {
    // Serialize credential checks / refresh issuance with password recovery.
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
  }

  async loginPassword(phone: string, password: string): Promise<AuthSession> {
    const user = await this.prisma.user.findUnique({ where: { phone } });
    if (!user?.passwordHash || user.deletedAt)
      throw new UnauthorizedException("账号或密码错误");
    const checkedHash = user.passwordHash;
    const ok = await bcrypt.compare(password, checkedHash);
    if (!ok) throw new UnauthorizedException("账号或密码错误");
    return this.prisma.$transaction(async (tx) => {
      await this.lockUser(tx, user.id);
      const current = await tx.user.findUnique({ where: { id: user.id } });
      if (
        !current ||
        current.deletedAt ||
        current.phone !== phone ||
        current.passwordHash !== checkedHash
      )
        throw new UnauthorizedException("账号或密码错误");
      return this.result(current, tx);
    });
  }

  /** OTP 登录:未注册则自动创建(免密新用户)。 */
  async loginOtp(phone: string, code: string): Promise<AuthSession> {
    const outcome = await this.otp.consume(phone, "login", code, async (tx) => {
      let user = await tx.user.findUnique({ where: { phone } });
      if (user) {
        await this.lockUser(tx, user.id);
        user = await tx.user.findUnique({ where: { id: user.id } });
        if (!user || user.deletedAt || user.phone !== phone)
          throw new UnauthorizedException("账号不可用，请重新获取验证码");
      } else {
        user = await tx.user.create({
          data: {
            phone,
            nickname: `旅人${phone.slice(-4)}`,
            wallet: { create: {} },
            membership: { create: {} },
          },
        });
      }
      return this.result(user, tx);
    });
    if (!outcome.valid) throw new UnauthorizedException("验证码错误或已过期");
    return outcome.value;
  }

  async refresh(refreshToken: string): Promise<TokenPair> {
    const payload = this.verifyRefreshToken(refreshToken);
    const tokenHash = this.hashToken(refreshToken);
    const issued = this.issueTokens(payload.sub);
    const now = new Date();

    const outcome = await this.prisma.$transaction(async (tx) => {
      await this.lockUser(tx, payload.sub);
      const current = await tx.refreshSession.findUnique({
        where: { id: payload.sid },
      });

      if (
        !current ||
        current.userId !== payload.sub ||
        current.tokenHash !== tokenHash ||
        current.expiresAt <= now
      ) {
        return "invalid" as const;
      }

      const activeUser = await tx.user.findUnique({
        where: { id: payload.sub },
        select: { deletedAt: true },
      });
      if (!activeUser || activeUser.deletedAt) return "invalid" as const;

      if (current.revokedAt) {
        await tx.refreshSession.updateMany({
          where: { userId: payload.sub, revokedAt: null },
          data: { revokedAt: now },
        });
        return "replayed" as const;
      }

      const revoked = await tx.refreshSession.updateMany({
        where: {
          id: current.id,
          userId: payload.sub,
          tokenHash,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: {
          revokedAt: now,
          replacedById: issued.session.id,
        },
      });

      // 并发使用同一个 refresh token 时，只允许一个轮换成功；失败者按重放处理。
      if (revoked.count !== 1) {
        await tx.refreshSession.updateMany({
          where: { userId: payload.sub, revokedAt: null },
          data: { revokedAt: now },
        });
        return "replayed" as const;
      }

      await tx.refreshSession.create({
        data: {
          ...issued.session,
          userId: payload.sub,
        },
      });
      return "rotated" as const;
    });

    if (outcome !== "rotated") {
      throw new UnauthorizedException(
        outcome === "replayed"
          ? "检测到刷新令牌重放，请重新登录"
          : "刷新令牌无效",
      );
    }

    return {
      accessToken: issued.accessToken,
      refreshToken: issued.refreshToken,
    };
  }

  async logout(refreshToken: string): Promise<{ ok: true }> {
    const payload = this.verifyRefreshToken(refreshToken);
    await this.prisma.refreshSession.updateMany({
      where: {
        id: payload.sid,
        userId: payload.sub,
        tokenHash: this.hashToken(refreshToken),
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
    return { ok: true };
  }

  async me(userId: string): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.deletedAt)
      throw new UnauthorizedException("用户不存在或已注销");
    return this.toPublic(user);
  }

  async deleteAccount(userId: string): Promise<{ deleted: true }> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await this.lockUser(tx, userId);
      await tx.refreshSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.authIdentity.deleteMany({ where: { userId } });
      await tx.userPoolFavorite.deleteMany({ where: { userId } });
      await tx.userPoolHistory.deleteMany({ where: { userId } });
      await tx.user.update({
        where: { id: userId },
        data: {
          phone: null,
          passwordHash: null,
          nickname: "已注销用户",
          avatarUrl: null,
          bio: null,
          lumioNo: null,
          isCreator: false,
          deletedAt: now,
        },
      });
    });
    return { deleted: true };
  }

  async resetPassword(
    phone: string,
    code: string,
    password: string,
  ): Promise<{ ok: true }> {
    const outcome = await this.otp.consume(phone, "reset", code, async (tx) => {
      const found = await tx.user.findUnique({ where: { phone } });
      if (!found) throw new UnauthorizedException("账号不存在");
      await this.lockUser(tx, found.id);
      const user = await tx.user.findUnique({ where: { id: found.id } });
      if (!user || user.deletedAt || user.phone !== phone)
        throw new UnauthorizedException("账号不存在");
      const passwordHash = await bcrypt.hash(password, 10);
      const now = new Date();
      await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
      await tx.refreshSession.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now },
      });
      return { ok: true } as const;
    });
    if (!outcome.valid) throw new UnauthorizedException("验证码错误或已过期");
    return outcome.value;
  }

  async changePassword(
    userId: string,
    oldPassword: string,
    newPassword: string,
  ): Promise<{ ok: true }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.deletedAt) {
      throw new UnauthorizedException("用户不存在或已注销");
    }
    if (!user.passwordHash) {
      throw new BadRequestException("该账号尚未设置密码，请使用找回密码");
    }
    const ok = await bcrypt.compare(oldPassword, user.passwordHash);
    if (!ok) throw new BadRequestException("原密码不正确");
    if (oldPassword === newPassword) {
      throw new BadRequestException("新密码不能与原密码相同");
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await bcrypt.hash(newPassword, 10) },
    });
    return { ok: true };
  }

  async changePhone(
    userId: string,
    phone: string,
    code: string,
  ): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.deletedAt) {
      throw new UnauthorizedException("用户不存在或已注销");
    }
    if (!(await this.otp.verify(phone, "bind", code))) {
      throw new BadRequestException("验证码错误或已过期");
    }
    if (user.phone === phone) {
      throw new BadRequestException("新手机号与当前绑定一致");
    }
    const taken = await this.prisma.user.findUnique({ where: { phone } });
    if (taken && taken.id !== userId) {
      throw new ConflictException("该手机号已被绑定");
    }
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { phone },
    });
    return this.toPublic(updated);
  }

  async updateProfile(userId: string, input: unknown): Promise<AuthUser> {
    return this.toPublic(
      await this.profiles.updateProfile(
        userId,
        typeof input === "string" ? { nickname: input } : input,
      ),
    );
  }
}
