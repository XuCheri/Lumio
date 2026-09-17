import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Inject,
  Patch,
  Post,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";

import { AuthService, type AuthResult, type PublicUser } from "./auth.service";
import { CurrentUserId } from "./current-user.decorator";
import {
  ChangePasswordDto,
  ChangePhoneDto,
  LoginOtpDto,
  LoginPasswordDto,
  RefreshDto,
  RegisterDto,
  ResetPasswordDto,
  SendOtpDto,
  UpdateProfileDto,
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
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: "发送短信验证码(dev 返回 devCode)" })
  @ApiCreatedResponse({ type: OtpSentDto })
  sendOtp(@Body() dto: SendOtpDto): Promise<{ sent: true; devCode?: string }> {
    return this.auth.sendOtp(dto.phone, dto.scene);
  }

  @Post("register")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: "注册(手机号 + 验证码 + 密码)" })
  @ApiCreatedResponse({ type: AuthSessionDto })
  register(@Body() dto: RegisterDto): Promise<AuthResult> {
    return this.auth.register(dto.phone, dto.code, dto.password, dto.nickname);
  }

  @Post("login")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: "密码登录" })
  @ApiCreatedResponse({ type: AuthSessionDto })
  loginPassword(@Body() dto: LoginPasswordDto): Promise<AuthResult> {
    return this.auth.loginPassword(dto.phone, dto.password);
  }

  @Post("otp/login")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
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
  @Header("Cache-Control", "no-store")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "当前登录用户资料" })
  @ApiOkResponse({ type: AuthUserDto })
  me(@CurrentUserId() userId: string): Promise<PublicUser> {
    return this.auth.me(userId);
  }

  @Patch("me")
  @Header("Cache-Control", "no-store")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: "更新昵称、个性签名和已上传的头像；未提供的可选字段保留",
  })
  @ApiBadRequestResponse()
  @ApiUnauthorizedResponse()
  @ApiOkResponse({ type: AuthUserDto })
  updateProfile(
    @CurrentUserId() userId: string,
    @Body() dto: UpdateProfileDto,
  ): Promise<PublicUser> {
    return this.auth.updateProfile(userId, dto);
  }

  @Post("password/reset")
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: "用验证码重置登录密码并撤销全部刷新会话" })
  @ApiCreatedResponse({ type: OkDto })
  @ApiBadRequestResponse({ description: "手机号、验证码或新密码格式无效" })
  @ApiUnauthorizedResponse({ description: "验证码错误、过期或账号不可用" })
  resetPassword(@Body() dto: ResetPasswordDto): Promise<{ ok: true }> {
    return this.auth.resetPassword(dto.phone, dto.code, dto.password);
  }

  @Post("password/change")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "登录态下修改密码" })
  @ApiCreatedResponse({ type: OkDto })
  @ApiBadRequestResponse({
    description: "原密码错误、新旧密码相同或参数无效；保留登录态",
  })
  @ApiUnauthorizedResponse({ description: "未登录、令牌失效或账号已注销" })
  changePassword(
    @CurrentUserId() userId: string,
    @Body() dto: ChangePasswordDto,
  ): Promise<{ ok: true }> {
    return this.auth.changePassword(userId, dto.oldPassword, dto.newPassword);
  }

  @Post("phone/change")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "换绑手机号（验证码发到新号）" })
  @ApiCreatedResponse({ type: AuthUserDto })
  @ApiBadRequestResponse({
    description: "验证码错误或过期、号码未改变或参数无效；保留登录态",
  })
  @ApiConflictResponse({ description: "手机号已被其他账号绑定；保留登录态" })
  @ApiUnauthorizedResponse({ description: "未登录、令牌失效或账号已注销" })
  changePhone(
    @CurrentUserId() userId: string,
    @Body() dto: ChangePhoneDto,
  ): Promise<PublicUser> {
    return this.auth.changePhone(userId, dto.phone, dto.code);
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
