import {
  Controller,
  Get,
  Header,
  Inject,
  Param,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import { CurrentUserId } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { AssetLibraryService } from "./asset-library.service";
import {
  AssetLibraryDetailDto,
  AssetLibraryPageDto,
  AssetLibraryPageQueryDto,
  AssetLibraryQueryDto,
  DrawLibraryItemDto,
  DrawLibraryPageDto,
  EmptyLibraryQueryDto,
  EntitlementLibraryItemDto,
  EntitlementLibraryPageDto,
} from "./asset-library.dto";
@ApiTags("me")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@ApiBadRequestResponse({ description: "查询参数或本人游标无效" })
@ApiNotFoundResponse({ description: "记录不存在" })
@ApiUnauthorizedResponse({ description: "账号未登录或已注销" })
@Controller("me")
export class AssetLibraryController {
  constructor(
    @Inject(AssetLibraryService) private readonly library: AssetLibraryService,
  ) {}
  @Get("asset-library")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: AssetLibraryPageDto })
  @ApiOperation({ summary: "本人作品档案、历史筛选与全账号数量统计" })
  assets(
    @CurrentUserId() userId: string,
    @Query() query: AssetLibraryQueryDto,
  ) {
    return this.library.assets(userId, query);
  }
  @Get("asset-library/:id")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: AssetLibraryDetailDto })
  @ApiOperation({ summary: "本人作品历史来源及精确逐次权益" })
  asset(
    @CurrentUserId() userId: string,
    @Param("id") id: string,
    @Query() query: AssetLibraryPageQueryDto,
  ) {
    return this.library.asset(userId, id, query);
  }
  @Get("entitlement-library")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: EntitlementLibraryPageDto })
  @ApiOperation({ summary: "本人权益档案，不表示交付成品已就绪" })
  entitlements(
    @CurrentUserId() userId: string,
    @Query() query: AssetLibraryPageQueryDto,
  ) {
    return this.library.entitlements(userId, query);
  }
  @Get("entitlement-library/:id")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: EntitlementLibraryItemDto })
  @ApiOperation({ summary: "本人权益来源及保存的有效条件" })
  entitlement(
    @CurrentUserId() userId: string,
    @Param("id") id: string,
    @Query() _query: EmptyLibraryQueryDto,
  ) {
    return this.library.entitlement(userId, id);
  }
  @Get("draw-library")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: DrawLibraryPageDto })
  @ApiOperation({ summary: "本人抽取历史与实际消耗" })
  draws(
    @CurrentUserId() userId: string,
    @Query() query: AssetLibraryPageQueryDto,
  ) {
    return this.library.draws(userId, query);
  }
  @Get("draw-library/:id")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: DrawLibraryItemDto })
  @ApiOperation({ summary: "本人逐次抽取、作品与权益链接" })
  draw(
    @CurrentUserId() userId: string,
    @Param("id") id: string,
    @Query() _query: EmptyLibraryQueryDto,
  ) {
    return this.library.draw(userId, id);
  }
}
