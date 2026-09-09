import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import {
  ApiCookieAuth,
  ApiOkResponse,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import {
  AdminOriginGuard,
  AdminRoleGuard,
  AdminRoles,
  AdminSessionGuard,
  type AdminRequest,
} from "./admin.guard";
import { WatermarkRenderService } from "../watermark/watermark-render.service";
import {
  ChangeRenderDto,
  RenderPageDto,
  RenderQueryDto,
  RenderSummaryDto,
} from "../watermark/watermark-render.dto";

@ApiTags("admin-watermark-renders")
@ApiCookieAuth("adminSession")
@ApiResponse({ status: 401, description: "需要有效后台会话" })
@ApiResponse({
  status: 403,
  description:
    "仅 owner 可查询用户出图任务或操作，且写请求必须来自允许的 Origin",
})
@ApiResponse({ status: 409, description: "版本／状态已变化或作者账号不可用" })
@UseGuards(AdminSessionGuard, AdminOriginGuard, AdminRoleGuard)
@AdminRoles("owner")
@Controller("admin/watermark-renders")
export class AdminWatermarkRenderController {
  constructor(
    @Inject(WatermarkRenderService)
    private readonly renders: WatermarkRenderService,
  ) {}
  @Get()
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: RenderPageDto })
  list(@Query() query: RenderQueryDto) {
    return this.renders.list(query);
  }
  @Post(":id/retry")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: RenderSummaryDto })
  retry(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: ChangeRenderDto,
    @Req() req: AdminRequest,
  ) {
    return this.renders.adminChange(id, req.adminProfile.id, "retry", body);
  }
  @Post(":id/cancel")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: RenderSummaryDto })
  cancel(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: ChangeRenderDto,
    @Req() req: AdminRequest,
  ) {
    return this.renders.adminChange(id, req.adminProfile.id, "cancel", body);
  }
}
