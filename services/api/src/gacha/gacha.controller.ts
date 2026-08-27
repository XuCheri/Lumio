import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";

import { CurrentUserId } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { DrawDto, PoolIdParamDto } from "./dto";
import { GachaService } from "./gacha.service";
import { DrawProgressDto, DrawResponseDto } from "./response.dto";

@ApiTags("gacha")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("gacha")
export class GachaController {
  constructor(
    @Inject(GachaService) private readonly gacha: GachaService,
  ) {}

  @Post("draw")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: "服务端权威抽取（事务 + 幂等 + 防超卖）" })
  @ApiCreatedResponse({ type: DrawResponseDto })
  draw(
    @CurrentUserId() userId: string,
    @Body() dto: DrawDto,
  ): Promise<DrawResponseDto> {
    return this.gacha.draw(userId, dto);
  }

  @Get("pools/:poolId/progress")
  @ApiOperation({ summary: "当前池版本下的收集进度与保底计数" })
  @ApiOkResponse({ type: DrawProgressDto })
  progress(
    @CurrentUserId() userId: string,
    @Param() params: PoolIdParamDto,
  ): Promise<DrawProgressDto> {
    return this.gacha.getProgress(userId, params.poolId);
  }
}
