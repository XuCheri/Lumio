import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import type { Request } from "express";

import { PrismaService } from "../prisma/prisma.service";

/** Bearer JWT 守卫:校验 access token,把 userId 挂到 req.userId。 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    @Inject(JwtService) private readonly jwt: JwtService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request & { userId?: string }>();
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer "))
      throw new UnauthorizedException("缺少登录凭证");
    const token = header.slice(7);

    let payload: { sub?: unknown; typ?: unknown };
    try {
      payload = this.jwt.verify<{ sub?: unknown; typ?: unknown }>(token);
    } catch {
      throw new UnauthorizedException("登录已失效,请重新登录");
    }

    if (
      payload.typ !== "access" ||
      typeof payload.sub !== "string" ||
      payload.sub.length === 0
    ) {
      throw new UnauthorizedException("登录已失效,请重新登录");
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, deletedAt: true },
    });
    if (!user || user.deletedAt !== null) {
      throw new UnauthorizedException("登录已失效,请重新登录");
    }

    req.userId = user.id;
    return true;
  }
}
