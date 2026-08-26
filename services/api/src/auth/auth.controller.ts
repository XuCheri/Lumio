import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Post,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";

import { AuthService, type AuthResult, type PublicUser } from "./auth.service";
import { CurrentUserId } from "./current-user.decorator";
import {
  LoginOtpDto,
  LoginPasswordDto,
  RefreshDto,
  RegisterDto,
  SendOtpDto,
} from "./dto";
import { JwtAuthGuard } from "./jwt-auth.guard";
import {
  AuthSessionDto,
  AuthUserDto,
  DeletedDto,
  OkDto,
  OtpSentDto,
  TokenPairDto,
} from "./response.dto";

@ApiTags("auth")
@Controller("auth")
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Post("otp/send")
  @ApiOperation({ summary: "发送短信验证码(dev 返回 devCode)" })
  @ApiCreatedResponse({ type: OtpSentDto })
  sendOtp(
    @Body() dto: SendOtpDto,
  ): Promise<{ sent: true; devCode?: string }> {
    return this.auth.sendOtp(dto.phone, dto.scene);
  }

  @Post("register")
  @ApiOperation({ summary: "注册(手机号 + 验证码 + 密码)" })
  @ApiCreatedResponse({ type: AuthSessionDto })
  register(@Body() dto: RegisterDto): Promise<AuthResult> {
    return this.auth.register(dto.phone, dto.code, dto.password, dto.nickname);
  }

  @Post("login")
  @ApiOperation({ summary: "密码登录" })
  @ApiCreatedResponse({ type: AuthSessionDto })
  loginPassword(@Body() dto: LoginPasswordDto): Promise<AuthResult> {
    return this.auth.loginPassword(dto.phone, dto.password);
  }

  @Post("otp/login")
  @ApiOperation({ summary: "验证码登录(未注册自动创建)" })
  @ApiCreatedResponse({ type: AuthSessionDto })
  loginOtp(@Body() dto: LoginOtpDto): Promise<AuthResult> {
    return this.auth.loginOtp(dto.phone, dto.code);
  }

  @Post("refresh")
  @ApiOperation({ summary: "用 refreshToken 换新 accessToken" })
  @ApiCreatedResponse({ type: TokenPairDto })
  refresh(
    @Body() dto: RefreshDto,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    return this.auth.refresh(dto.refreshToken);
  }

  @Post("logout")
  @ApiOperation({ summary: "登出并撤销 refreshToken（可重复调用）" })
  @ApiCreatedResponse({ type: OkDto })
  logout(@Body() dto: RefreshDto): Promise<{ ok: true }> {
    return this.auth.logout(dto.refreshToken);
  }

  @Get("me")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "当前登录用户资料" })
  @ApiOkResponse({ type: AuthUserDto })
  me(@CurrentUserId() userId: string): Promise<PublicUser> {
    return this.auth.me(userId);
  }

  @Delete("account")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "注销账号（撤销会话并去标识化，保留交易审计）" })
  @ApiOkResponse({ type: DeletedDto })
  deleteAccount(@CurrentUserId() userId: string): Promise<{ deleted: true }> {
    return this.auth.deleteAccount(userId);
  }
}
