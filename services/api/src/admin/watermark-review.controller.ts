import {
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
  Req,
  StreamableFile,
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
import { WatermarkReviewService } from "../watermark/watermark-review.service";
import {
  DecideWatermarkReviewDto,
  WatermarkReviewPageDto,
  WatermarkReviewQueryDto,
  WatermarkReviewSummaryDto,
  WatermarkReviewViewDto,
} from "../watermark/watermark-review.dto";

@ApiTags("admin-watermark-reviews")
@ApiCookieAuth("adminSession")
@ApiResponse({ status: 400, description: "操作输入无效或退回原因缺失" })
@ApiResponse({ status: 401, description: "需要有效后台会话" })
@ApiResponse({ status: 403, description: "角色或来源无权限" })
@ApiResponse({ status: 404, description: "审核记录或此版本引用素材不存在" })
@ApiResponse({ status: 409, description: "版本冲突、状态已变化或作者账号不可用" })
@ApiResponse({ status: 503, description: "私有存储验证失败，不允许通过" })
@UseGuards(AdminSessionGuard, AdminOriginGuard, AdminRoleGuard)
@Controller("admin/watermark-reviews")
export class AdminWatermarkReviewController {
  constructor(
    @Inject(WatermarkReviewService)
    private readonly reviews: WatermarkReviewService,
  ) {}
  @Get()
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: WatermarkReviewPageDto })
  list(@Query() query: WatermarkReviewQueryDto) {
    return this.reviews.list(query);
  }
  @Get(":id")
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: WatermarkReviewViewDto })
  get(@Param("id", ParseUUIDPipe) id: string) {
    return this.reviews.get(id);
  }
  @Put(":id/decision")
  @AdminRoles("owner")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: WatermarkReviewSummaryDto })
  decide(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: DecideWatermarkReviewDto,
    @Req() req: AdminRequest,
  ) {
    return this.reviews.decide(req.adminProfile.id, id, body);
  }
  @Get(":id/materials/:materialId")
  @AdminRoles("owner", "viewer")
  @Header("Cache-Control", "no-store")
  @Header("X-Content-Type-Options", "nosniff")
  @ApiOkResponse({
    content: { "image/webp": { schema: { type: "string", format: "binary" } } },
    description: "仅限此审核版本引用的私有素材",
  })
  async material(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("materialId", ParseUUIDPipe) materialId: string,
  ) {
    return new StreamableFile(await this.reviews.readMaterial(id, materialId), {
      type: "image/webp",
      disposition: "attachment; filename=review-material.webp",
    });
  }
}
