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
  StreamableFile,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import { CurrentUserId } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { WatermarkRenderService } from "./watermark-render.service";
import {
  ChangeRenderDto,
  CreateRenderDto,
  RenderPageDto,
  RenderQueryDto,
  RenderSummaryDto,
} from "./watermark-render.dto";

@ApiTags("watermark-renders")
@ApiBearerAuth()
@ApiResponse({ status: 400, description: "流程／素材／替换内容无效" })
@ApiResponse({ status: 401, description: "需要有效用户登录" })
@ApiResponse({ status: 404, description: "自己的资源或任务不存在" })
@ApiResponse({ status: 409, description: "状态／版本冲突或成品未完成" })
@ApiResponse({ status: 422, description: "工程任务／空间上限" })
@ApiResponse({ status: 503, description: "出图或私有存储尚未配置／暂不可用" })
@UseGuards(JwtAuthGuard)
@Controller("me/watermark/renders")
export class WatermarkRenderController {
  constructor(
    @Inject(WatermarkRenderService)
    private readonly renders: WatermarkRenderService,
  ) {}
  @Post()
  @Header("Cache-Control", "no-store")
  @ApiCreatedResponse({ type: RenderSummaryDto })
  create(@CurrentUserId() userId: string, @Body() body: CreateRenderDto) {
    return this.renders.create(userId, body);
  }
  @Get()
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: RenderPageDto })
  list(@CurrentUserId() userId: string, @Query() query: RenderQueryDto) {
    return this.renders.list(query, userId);
  }
  @Get(":id")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: RenderSummaryDto })
  get(@CurrentUserId() userId: string, @Param("id", ParseUUIDPipe) id: string) {
    return this.renders.get(id, userId);
  }
  @Post(":id/retry")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: RenderSummaryDto })
  retry(
    @CurrentUserId() userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: ChangeRenderDto,
  ) {
    return this.renders.change(id, userId, "retry", body);
  }
  @Post(":id/cancel")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: RenderSummaryDto })
  cancel(
    @CurrentUserId() userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: ChangeRenderDto,
  ) {
    return this.renders.change(id, userId, "cancel", body);
  }
  @Get(":id/content")
  @Header("Cache-Control", "no-store")
  @Header("X-Content-Type-Options", "nosniff")
  @ApiOkResponse({
    content: { "image/png": { schema: { type: "string", format: "binary" } } },
  })
  async content(
    @CurrentUserId() userId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return new StreamableFile(await this.renders.content(id, userId), {
      type: "image/png",
      disposition: "attachment; filename=watermark-result.png",
    });
  }
}
