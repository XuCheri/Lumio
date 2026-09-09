import {
  Controller,
  Get,
  Inject,
  Param,
  StreamableFile,
  Header,
} from "@nestjs/common";
import { CatalogPreviewService } from "./catalog-preview.service";
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from "@nestjs/swagger";

import { CatalogService } from "./catalog.service";
import { CatalogCreatorDto, CatalogHomeDto, CatalogPoolDto } from "./dto";

@ApiTags("catalog")
@Controller("catalog")
export class CatalogController {
  constructor(
    @Inject(CatalogService) private readonly catalog: CatalogService,
    @Inject(CatalogPreviewService)
    private readonly previews: CatalogPreviewService,
  ) {}

  @Get("items/:id/preview")
  @Header("Cache-Control", "no-store")
  @Header("X-Content-Type-Options", "nosniff")
  @ApiOperation({ summary: "已发布作品的低清水印预览，供目录及历史资产展示" })
  @ApiOkResponse({ schema: { type: "string", format: "binary" } })
  @ApiNotFoundResponse()
  @ApiServiceUnavailableResponse({
    description: "私有预览读取或完整性校验失败",
  })
  async preview(@Param("id") id: string) {
    return new StreamableFile(await this.previews.get(id), {
      type: "image/webp",
      disposition: "inline",
    });
  }

  @Get("home")
  @ApiOperation({ summary: "移动端首页目录聚合" })
  @ApiOkResponse({ type: CatalogHomeDto })
  home(): Promise<CatalogHomeDto> {
    return this.catalog.home();
  }

  @Get("pools")
  @ApiOperation({ summary: "当前可用奖池" })
  @ApiOkResponse({ type: CatalogPoolDto, isArray: true })
  pools(): Promise<CatalogPoolDto[]> {
    return this.catalog.listPools();
  }

  @Get("pools/:id")
  @ApiOperation({ summary: "当前可用奖池详情" })
  @ApiOkResponse({ type: CatalogPoolDto })
  @ApiNotFoundResponse({ description: "奖池不存在、已结束或已过期" })
  pool(@Param("id") id: string): Promise<CatalogPoolDto> {
    return this.catalog.getPool(id);
  }

  @Get("creators")
  @ApiOperation({ summary: "拥有当前可用奖池的创作者" })
  @ApiOkResponse({ type: CatalogCreatorDto, isArray: true })
  creators(): Promise<CatalogCreatorDto[]> {
    return this.catalog.listCreators();
  }
}
