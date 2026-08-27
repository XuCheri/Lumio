import { Controller, Get, Inject, UseGuards } from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";

import { CurrentUserId } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { AssetsService } from "./assets.service";
import { OwnedAssetDto } from "./dto";

@ApiTags("me")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("me")
export class AssetsController {
  constructor(
    @Inject(AssetsService) private readonly assetsService: AssetsService,
  ) {}

  @Get("assets")
  @ApiOperation({ summary: "当前用户已拥有的扭蛋资产" })
  @ApiOkResponse({ type: OwnedAssetDto, isArray: true })
  assets(@CurrentUserId() userId: string): Promise<OwnedAssetDto[]> {
    return this.assetsService.listOwned(userId);
  }
}
