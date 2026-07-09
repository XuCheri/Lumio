import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import type { Request } from "express";

/** Bearer JWT 守卫:校验 access token,把 userId 挂到 req.userId。 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<Request & { userId?: string }>();
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) throw new UnauthorizedException("缺少登录凭证");
    const token = header.slice(7);
    try {
      const payload = this.jwt.verify<{ sub: string; typ?: string }>(token);
      if (payload.typ === "refresh") throw new Error("refresh token not allowed here");
      req.userId = payload.sub;
      return true;
    } catch {
      throw new UnauthorizedException("登录已失效,请重新登录");
    }
  }
}
