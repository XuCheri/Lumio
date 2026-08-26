import { Controller, Get, Inject, Param } from "@nestjs/common";
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";

import { CatalogService } from "./catalog.service";
import { CatalogCreatorDto, CatalogHomeDto, CatalogPoolDto } from "./dto";

@ApiTags("catalog")
@Controller("catalog")
export class CatalogController {
  constructor(
    @Inject(CatalogService) private readonly catalog: CatalogService,
  ) {}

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
