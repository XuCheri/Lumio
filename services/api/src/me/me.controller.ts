import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiBody,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import { CurrentUserId } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { PoolCollectionsService } from "./pool-collections.service";
import {
  PoolCollectionPageDto,
  PoolCollectionQueryDto,
  PoolCollectionStateDto,
  SetPoolFavoriteDto,
} from "./dto";

@ApiTags("me-collections")
@ApiBearerAuth()
@ApiResponse({ status: 400, description: "参数无效或包含未知字段" })
@ApiResponse({ status: 401, description: "需要有效且未注销的账号" })
@UseGuards(JwtAuthGuard)
@Controller("me/collections")
export class MeController {
  constructor(
    @Inject(PoolCollectionsService)
    private readonly collections: PoolCollectionsService,
  ) {}

  @Get()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "当前账号的奖池收藏或最近浏览；保留下架编号" })
  @ApiOkResponse({ type: PoolCollectionPageDto })
  list(
    @CurrentUserId() userId: string,
    @Query() query: PoolCollectionQueryDto,
  ) {
    return this.collections.list(userId, query);
  }

  @Get(":poolId")
  @Header("Cache-Control", "no-store")
  @ApiParam({
    name: "poolId",
    schema: { type: "string", minLength: 1, maxLength: 200 },
  })
  @ApiOperation({ summary: "当前账号对该编号的状态，不透露非公开池信息" })
  @ApiOkResponse({ type: PoolCollectionStateDto })
  state(@CurrentUserId() userId: string, @Param("poolId") poolId: string) {
    return this.collections.get(userId, poolId);
  }

  @Put(":poolId/favorite")
  @Header("Cache-Control", "no-store")
  @ApiParam({
    name: "poolId",
    schema: { type: "string", minLength: 1, maxLength: 200 },
  })
  @ApiOperation({ summary: "设置明确收藏状态；取消下架池收藏仍可执行" })
  @ApiBody({
    schema: {
      type: "object",
      required: ["favorite"],
      properties: { favorite: { type: "boolean" } },
      additionalProperties: false,
    },
  })
  @ApiResponse({ status: 404, description: "新增收藏的奖池不存在或当前不可见" })
  @ApiResponse({ status: 422, description: "收藏已达 1000 条上限" })
  @ApiOkResponse({ type: PoolCollectionStateDto })
  favorite(
    @CurrentUserId() userId: string,
    @Param("poolId") poolId: string,
    @Body() body: SetPoolFavoriteDto,
  ) {
    return this.collections.setFavorite(userId, poolId, body);
  }

  @Post(":poolId/view")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @ApiParam({
    name: "poolId",
    schema: { type: "string", minLength: 1, maxLength: 200 },
  })
  @ApiOperation({ summary: "记录当前公开池浏览，按账号去重保留最近 50 条" })
  @ApiBody({
    schema: { type: "object", properties: {}, additionalProperties: false },
  })
  @ApiResponse({ status: 404, description: "奖池不存在或当前不可见" })
  @ApiOkResponse({ type: PoolCollectionStateDto })
  view(
    @CurrentUserId() userId: string,
    @Param("poolId") poolId: string,
    @Body() body: unknown,
  ) {
    return this.collections.recordView(userId, poolId, body);
  }
}
