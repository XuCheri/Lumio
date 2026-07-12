import { ConflictException, Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import type { User } from "@prisma/client";
import * as bcrypt from "bcryptjs";

import { PrismaService } from "../prisma/prisma.service";
import { OtpStore } from "./otp.store";

export type PublicUser = {
  id: string;
  phone: string | null;
  nickname: string;
  avatarUrl: string | null;
  level: number;
  ageVerified: boolean;
  isCreator: boolean;
};

export type AuthResult = { user: PublicUser; accessToken: string; refreshToken: string };

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly otp: OtpStore,
  ) {}

  private toPublic(u: User): PublicUser {
    return {
      id: u.id,
      phone: u.phone,
      nickname: u.nickname,
      avatarUrl: u.avatarUrl,
      level: u.level,
      ageVerified: u.ageVerified,
      isCreator: u.isCreator,
    };
  }

  private tokens(userId: string): { accessToken: string; refreshToken: string } {
    return {
      accessToken: this.jwt.sign({ sub: userId }),
      refreshToken: this.jwt.sign({ sub: userId, typ: "refresh" }, { expiresIn: "30d" }),
    };
  }

  private result(u: User): AuthResult {
    return { user: this.toPublic(u), ...this.tokens(u.id) };
  }

  sendOtp(phone: string): { sent: true; devCode: string } {
    const code = this.otp.issue(phone);
    // 上线后 devCode 不返回;这里方便本地联调
    return { sent: true, devCode: code };
  }

  async register(phone: string, code: string, password: string, nickname?: string): Promise<AuthResult> {
    if (!this.otp.verify(phone, code)) throw new UnauthorizedException("验证码错误或已过期");
    const existing = await this.prisma.user.findUnique({ where: { phone } });
    if (existing) throw new ConflictException("该手机号已注册");
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await this.prisma.user.create({
      data: {
        phone,
        passwordHash,
        nickname: nickname?.trim() || `旅人${phone.slice(-4)}`,
        wallet: { create: {} },
        membership: { create: {} },
      },
    });
    return this.result(user);
  }

  async loginPassword(phone: string, password: string): Promise<AuthResult> {
    const user = await this.prisma.user.findUnique({ where: { phone } });
    if (!user?.passwordHash) throw new UnauthorizedException("账号或密码错误");
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) throw new UnauthorizedException("账号或密码错误");
    return this.result(user);
  }

  /** OTP 登录:未注册则自动创建(免密新用户)。 */
  async loginOtp(phone: string, code: string): Promise<AuthResult> {
    if (!this.otp.verify(phone, code)) throw new UnauthorizedException("验证码错误或已过期");
    let user = await this.prisma.user.findUnique({ where: { phone } });
    if (!user) {
      user = await this.prisma.user.create({
        data: { phone, nickname: `旅人${phone.slice(-4)}`, wallet: { create: {} }, membership: { create: {} } },
      });
    }
    return this.result(user);
  }

  async refresh(refreshToken: string): Promise<{ accessToken: string; refreshToken: string }> {
    let sub: string;
    try {
      const payload = this.jwt.verify<{ sub: string; typ?: string }>(refreshToken);
      if (payload.typ !== "refresh") throw new Error("not a refresh token");
      sub = payload.sub;
    } catch {
      throw new UnauthorizedException("刷新令牌无效");
    }
    const user = await this.prisma.user.findUnique({ where: { id: sub } });
    if (!user) throw new UnauthorizedException("用户不存在");
    return this.tokens(user.id);
  }

  async me(userId: string): Promise<PublicUser> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException("用户不存在");
    return this.toPublic(user);
  }

  async deleteAccount(userId: string): Promise<{ deleted: true }> {
    await this.prisma.user.delete({ where: { id: userId } });
    return { deleted: true };
  }
}
