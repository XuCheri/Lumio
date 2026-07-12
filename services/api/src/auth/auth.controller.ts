import { Body, Controller, Delete, Get, Post, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";

import { AuthService, type AuthResult, type PublicUser } from "./auth.service";
import { CurrentUserId } from "./current-user.decorator";
import { LoginOtpDto, LoginPasswordDto, RefreshDto, RegisterDto, SendOtpDto } from "./dto";
import { JwtAuthGuard } from "./jwt-auth.guard";

@ApiTags("auth")
@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post("otp/send")
  @ApiOperation({ summary: "发送短信验证码(dev 返回 devCode)" })
  sendOtp(@Body() dto: SendOtpDto): { sent: true; devCode: string } {
    return this.auth.sendOtp(dto.phone);
  }

  @Post("register")
  @ApiOperation({ summary: "注册(手机号 + 验证码 + 密码)" })
  register(@Body() dto: RegisterDto): Promise<AuthResult> {
    return this.auth.register(dto.phone, dto.code, dto.password, dto.nickname);
  }

  @Post("login")
  @ApiOperation({ summary: "密码登录" })
  loginPassword(@Body() dto: LoginPasswordDto): Promise<AuthResult> {
    return this.auth.loginPassword(dto.phone, dto.password);
  }

  @Post("otp/login")
  @ApiOperation({ summary: "验证码登录(未注册自动创建)" })
  loginOtp(@Body() dto: LoginOtpDto): Promise<AuthResult> {
    return this.auth.loginOtp(dto.phone, dto.code);
  }

  @Post("refresh")
  @ApiOperation({ summary: "用 refreshToken 换新 accessToken" })
  refresh(@Body() dto: RefreshDto): Promise<{ accessToken: string; refreshToken: string }> {
    return this.auth.refresh(dto.refreshToken);
  }

  @Post("logout")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "登出(客户端丢弃令牌;M1 无服务端黑名单)" })
  logout(): { ok: true } {
    return { ok: true };
  }

  @Get("me")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "当前登录用户资料" })
  me(@CurrentUserId() userId: string): Promise<PublicUser> {
    return this.auth.me(userId);
  }

  @Delete("account")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "注销账号(删除用户,级联清数据)" })
  deleteAccount(@CurrentUserId() userId: string): Promise<{ deleted: true }> {
    return this.auth.deleteAccount(userId);
  }
}
