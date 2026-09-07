import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  SetMetadata,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Reflector } from "@nestjs/core";
import type { AdminProfile, PlatformAdminRole } from "@lumio/shared";
import type { Request } from "express";

import { AdminService, readAdminToken } from "./admin.service";

export type AdminRequest = Request & { adminProfile: AdminProfile };
const ROLES = "lumio.admin.roles";
export const AdminRoles = (...roles: PlatformAdminRole[]) =>
  SetMetadata(ROLES, roles);

@Injectable()
export class AdminSessionGuard implements CanActivate {
  constructor(@Inject(AdminService) private readonly admin: AdminService) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AdminRequest>();
    request.adminProfile = await this.admin.authenticate(
      readAdminToken(request.headers.cookie),
    );
    return true;
  }
}

@Injectable()
export class AdminRoleGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext) {
    const roles = this.reflector.getAllAndOverride<PlatformAdminRole[]>(ROLES, [
      context.getHandler(),
      context.getClass(),
    ]) ?? ["owner"];
    if (
      !roles.includes(
        context.switchToHttp().getRequest<AdminRequest>().adminProfile.role,
      )
    )
      throw new ForbiddenException("当前账号没有此操作权限");
    return true;
  }
}

/** HttpOnly Cookie 会话的写请求必须来自明确配置的后台来源。 */
@Injectable()
export class AdminOriginGuard implements CanActivate {
  constructor(@Inject(ConfigService) private readonly config: ConfigService) {}
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return true;
    const origins = (
      this.config.get<string>("ADMIN_ORIGINS") ??
      (this.config.get<string>("NODE_ENV") === "production"
        ? ""
        : "http://localhost:3002,http://127.0.0.1:3002")
    )
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean);
    if (!request.headers.origin || !origins.includes(request.headers.origin))
      throw new ForbiddenException("后台请求来源不被允许");
    return true;
  }
}
