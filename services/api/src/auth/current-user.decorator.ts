import { createParamDecorator, type ExecutionContext } from "@nestjs/common";
import type { Request } from "express";

/** 取当前登录用户 id(需配合 JwtAuthGuard)。 */
export const CurrentUserId = createParamDecorator((_data: unknown, ctx: ExecutionContext): string => {
  const req = ctx.switchToHttp().getRequest<Request & { userId?: string }>();
  return req.userId ?? "";
});
