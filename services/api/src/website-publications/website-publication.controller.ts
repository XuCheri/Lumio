import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { CurrentUserId } from "../auth/current-user.decorator";
import {
  AdminOriginGuard,
  AdminRoleGuard,
  AdminRoles,
  AdminSessionGuard,
  type AdminRequest,
} from "../admin/admin.guard";
import {
  AdminPublicationDetailDto,
  AdminPublicationPageDto,
  CreatePublicationDto,
  OwnedPublicationDetailDto,
  OwnedPublicationPageDto,
  PrivatePublicationQueryDto,
  PublicationRevisionDto,
  PublicPublicationDto,
  PublicPublicationPageDto,
  PublicPublicationQueryDto,
  ReviewPublicationDto,
  SubmitPublicationDto,
  UpdatePublicationDto,
} from "./website-publication.dto";
import { WebsitePublicationService } from "./website-publication.service";

@ApiTags("website-publications")
@Controller("website/publications")
export class PublicWebsitePublicationController {
  constructor(
    @Inject(WebsitePublicationService)
    private readonly publications: WebsitePublicationService,
  ) {}
  @Get()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "公开信息列表，仅返回审核通过且作者有效的信息" })
  @ApiOkResponse({ type: PublicPublicationPageDto })
  list(@Query() query: PublicPublicationQueryDto) {
    return this.publications.listPublic(query);
  }
  @Get(":id")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: PublicPublicationDto })
  @ApiResponse({ status: 404, description: "信息不存在或未公开" })
  get(@Param("id", ParseUUIDPipe) id: string) {
    return this.publications.getPublic(id);
  }
}

@ApiTags("website-my-publications")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@ApiResponse({ status: 401, description: "需要有效用户会话" })
@ApiResponse({ status: 400, description: "内容不合法或包含额外字段" })
@ApiResponse({ status: 404, description: "本人信息不存在" })
@ApiResponse({ status: 409, description: "版本、状态冲突或超出信息数量上限" })
@Controller("website/me/publications")
export class OwnedWebsitePublicationController {
  constructor(
    @Inject(WebsitePublicationService)
    private readonly publications: WebsitePublicationService,
  ) {}
  @Get()
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: OwnedPublicationPageDto })
  list(
    @CurrentUserId() userId: string,
    @Query() query: PrivatePublicationQueryDto,
  ) {
    return this.publications.listOwned(userId, query);
  }
  @Get(":id")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: OwnedPublicationDetailDto })
  get(@CurrentUserId() userId: string, @Param("id", ParseUUIDPipe) id: string) {
    return this.publications.getOwned(userId, id);
  }
  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Header("Cache-Control", "no-store")
  @ApiCreatedResponse({ type: OwnedPublicationDetailDto })
  create(@CurrentUserId() userId: string, @Body() input: CreatePublicationDto) {
    return this.publications.create(userId, input);
  }
  @Patch(":id")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "编辑本人信息；任何已公开内容修改后均下架为草稿，需要重新审核",
  })
  @ApiOkResponse({ type: OwnedPublicationDetailDto })
  update(
    @CurrentUserId() userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: UpdatePublicationDto,
  ) {
    return this.publications.update(userId, id, input);
  }
  @Post(":id/submit")
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: OwnedPublicationDetailDto })
  submit(
    @CurrentUserId() userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: SubmitPublicationDto,
  ) {
    return this.publications.submit(
      userId,
      id,
      input.revision,
      input.publicContactConsent,
    );
  }
  @Post(":id/withdraw")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: OwnedPublicationDetailDto })
  withdraw(
    @CurrentUserId() userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: PublicationRevisionDto,
  ) {
    return this.publications.withdraw(userId, id, input.revision);
  }
}

@ApiTags("admin-website-publications")
@ApiCookieAuth("adminSession")
@UseGuards(AdminSessionGuard, AdminOriginGuard, AdminRoleGuard)
@ApiResponse({ status: 401, description: "需要后台会话" })
@ApiResponse({ status: 403, description: "角色或 Origin 不允许" })
@ApiResponse({ status: 400, description: "字段不合法或缺少驳回/下架原因" })
@ApiResponse({ status: 409, description: "版本、状态冲突或发布者已注销" })
@Controller("admin/website-publications")
export class AdminWebsitePublicationController {
  constructor(
    @Inject(WebsitePublicationService)
    private readonly publications: WebsitePublicationService,
  ) {}
  @Get()
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: AdminPublicationPageDto })
  list(@Query() query: PrivatePublicationQueryDto) {
    return this.publications.listAdmin(query);
  }
  @Get(":id")
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: AdminPublicationDetailDto })
  get(@Param("id", ParseUUIDPipe) id: string) {
    return this.publications.getAdmin(id);
  }
  @Post(":id/review")
  @HttpCode(200)
  @AdminRoles("owner")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: AdminPublicationDetailDto })
  review(
    @Req() req: AdminRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: ReviewPublicationDto,
  ) {
    return this.publications.review(req.adminProfile.id, id, input);
  }
}
