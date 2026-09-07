import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ApiCookieAuth, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Request, Response } from "express";

import { OkDto } from "../auth/response.dto";
import {
  AdminOriginGuard,
  AdminRoleGuard,
  AdminRoles,
  AdminSessionGuard,
  type AdminRequest,
} from "./admin.guard";
import {
  ADMIN_COOKIE,
  ADMIN_SESSION_MS,
  AdminService,
  readAdminToken,
} from "./admin.service";
import {
  AdminAccountDto,
  AdminDashboardDto,
  AdminLoginDto,
  AdminProfileDto,
} from "./dto";

@ApiTags("admin")
@Controller("admin/auth")
@UseGuards(AdminOriginGuard)
export class AdminAuthController {
  constructor(
    @Inject(AdminService) private readonly admin: AdminService,
    @Inject(ConfigService) private readonly config: ConfigService,
  ) {}

  private cookieOptions() {
    return {
      httpOnly: true,
      secure: this.config.get<string>("NODE_ENV") === "production",
      sameSite: "strict" as const,
      path: "/api/admin",
    };
  }

  @Post("login")
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOkResponse({ type: AdminProfileDto })
  async login(
    @Body() input: AdminLoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.admin.login(
      input,
      readAdminToken(request.headers.cookie),
    );
    response.cookie(ADMIN_COOKIE, result.token, {
      ...this.cookieOptions(),
      maxAge: ADMIN_SESSION_MS,
    });
    response.setHeader("Cache-Control", "no-store");
    return result.profile;
  }

  @Get("me")
  @UseGuards(AdminSessionGuard)
  @ApiCookieAuth("adminSession")
  @ApiOkResponse({ type: AdminProfileDto })
  me(
    @Req() request: AdminRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    response.setHeader("Cache-Control", "no-store");
    return request.adminProfile;
  }

  @Post("logout")
  @HttpCode(200)
  @ApiOkResponse({ type: OkDto })
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.admin.logout(readAdminToken(request.headers.cookie));
    response.clearCookie(ADMIN_COOKIE, this.cookieOptions());
    return { ok: true };
  }
}

@ApiTags("admin")
@ApiCookieAuth("adminSession")
@Controller("admin")
@UseGuards(AdminSessionGuard, AdminRoleGuard, AdminOriginGuard)
export class AdminController {
  constructor(@Inject(AdminService) private readonly admin: AdminService) {}

  @Get("dashboard")
  @AdminRoles("owner", "viewer")
  @ApiOkResponse({ type: AdminDashboardDto })
  dashboard(@Res({ passthrough: true }) response: Response) {
    response.setHeader("Cache-Control", "no-store");
    return this.admin.dashboard();
  }

  @Get("accounts")
  @AdminRoles("owner")
  @ApiOkResponse({ type: AdminAccountDto, isArray: true })
  accounts(@Res({ passthrough: true }) response: Response) {
    response.setHeader("Cache-Control", "no-store");
    return this.admin.accounts();
  }
}
