import {
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import { CurrentUserId } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { OwnWatermarkProductService } from "./own-watermark-product.service";
import { WatermarkRenderService } from "./watermark-render.service";
import { RenderSummaryDto } from "./watermark-render.dto";
import {
  CreateOwnWatermarkProductRenderDto,
  OwnWatermarkProductPageDto,
  OwnWatermarkProductQueryDto,
  OwnWatermarkProductVersionPageDto,
  OwnWatermarkProductVersionQueryDto,
  OwnWatermarkProductVersionViewDto,
  OwnWatermarkProductViewDto,
} from "./own-watermark-product.dto";

@ApiTags("own-watermark-products")
@ApiBearerAuth()
@ApiResponse({ status: 400, description: "输入或查询参数无效" })
@ApiResponse({ status: 401, description: "需要有效作者账号" })
@ApiResponse({ status: 404, description: "自己的商品或固定版本不存在" })
@ApiResponse({
  status: 409,
  description: "商品归档、版本未审核通过或请求编号冲突",
})
@UseGuards(JwtAuthGuard)
@Controller("me/watermark/products")
export class OwnWatermarkProductController {
  constructor(
    @Inject(OwnWatermarkProductService)
    private readonly products: OwnWatermarkProductService,
    @Inject(WatermarkRenderService)
    private readonly renders: WatermarkRenderService,
  ) {}
  @Get()
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: OwnWatermarkProductPageDto })
  list(
    @CurrentUserId() userId: string,
    @Query() query: OwnWatermarkProductQueryDto,
  ) {
    return this.products.list(userId, query);
  }
  @Get(":id")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: OwnWatermarkProductViewDto })
  get(@CurrentUserId() userId: string, @Param("id", ParseUUIDPipe) id: string) {
    return this.products.get(userId, id);
  }
  @Get(":id/versions")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: OwnWatermarkProductVersionPageDto })
  versions(
    @CurrentUserId() userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Query() query: OwnWatermarkProductVersionQueryDto,
  ) {
    return this.products.versions(userId, id, query);
  }
  @Get(":id/versions/:versionId")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: OwnWatermarkProductVersionViewDto })
  version(
    @CurrentUserId() userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("versionId", ParseUUIDPipe) versionId: string,
  ) {
    return this.products.version(userId, id, versionId);
  }
  @Post(":id/versions/:versionId/renders")
  @Header("Cache-Control", "no-store")
  @ApiCreatedResponse({ type: RenderSummaryDto })
  @ApiResponse({ status: 422, description: "任务或存储工程上限" })
  @ApiResponse({ status: 503, description: "Worker或私有对象存储未配置" })
  @ApiBody({
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["id", "inputMaterialId"],
      properties: {
        id: { type: "string", format: "uuid" },
        inputMaterialId: { type: "string", format: "uuid" },
        slotValues: {
          type: "object",
          maxProperties: 120,
          additionalProperties: { type: "string", maxLength: 2000 },
        },
      },
    },
  })
  render(
    @CurrentUserId() userId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("versionId", ParseUUIDPipe) versionId: string,
    @Body() body: CreateOwnWatermarkProductRenderDto,
  ) {
    return this.renders.createProductVersion(userId, id, versionId, body);
  }
}
