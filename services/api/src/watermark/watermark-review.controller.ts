import {
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { CurrentUserId } from "../auth/current-user.decorator";
import { WatermarkReviewService } from "./watermark-review.service";
import {
  SubmitWatermarkReviewDto,
  WatermarkReviewQueryDto,
  WatermarkReviewPageDto,
  WatermarkReviewSummaryDto,
  WatermarkReviewViewDto,
  WithdrawWatermarkReviewDto,
} from "./watermark-review.dto";

@ApiTags("watermark-reviews")
@ApiBearerAuth()
@ApiResponse({ status: 400, description: "提交或操作输入无效" })
@ApiResponse({ status: 401, description: "需要有效用户登录" })
@ApiResponse({
  status: 404,
  description: "版本或审核记录不存在／不属于当前用户",
})
@ApiResponse({ status: 409, description: "版本冲突、重复提交或状态已经变化" })
@ApiResponse({ status: 422, description: "待审核数量达上限" })
@ApiResponse({ status: 503, description: "私有素材暂时不可验证" })
@UseGuards(JwtAuthGuard)
@Controller("me/watermark/reviews")
export class WatermarkReviewController {
  constructor(
    @Inject(WatermarkReviewService)
    private readonly reviews: WatermarkReviewService,
  ) {}
  @Get()
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: WatermarkReviewPageDto })
  list(
    @CurrentUserId() userId: string,
    @Query() query: WatermarkReviewQueryDto,
  ) {
    return this.reviews.list(query, userId);
  }
  @Get(":id")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: WatermarkReviewViewDto })
  get(@CurrentUserId() userId: string, @Param("id", ParseUUIDPipe) id: string) {
    return this.reviews.get(id, userId);
  }
  @Post()
  @Header("Cache-Control", "no-store")
  @ApiCreatedResponse({ type: WatermarkReviewSummaryDto })
  submit(
    @CurrentUserId() userId: string,
    @Body() body: SubmitWatermarkReviewDto,
  ) {
    return this.reviews.submit(userId, body);
  }
  @Put(":id/withdraw")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: WatermarkReviewSummaryDto })
  withdraw(
    @CurrentUserId() userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: WithdrawWatermarkReviewDto,
  ) {
    return this.reviews.withdraw(userId, id, body);
  }
}
