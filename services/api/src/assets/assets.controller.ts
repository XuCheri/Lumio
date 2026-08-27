import { Controller, Get, Inject, Param, UseGuards } from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";

import { CurrentUserId } from "../auth/current-user.decorator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { EntitlementDownloadDto } from "../commerce/dto";
import { StorageService } from "../storage/storage.service";
import { AssetsService } from "./assets.service";
import { EntitlementDto, OwnedAssetDto } from "./dto";

@ApiTags("me")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("me")
export class AssetsController {
  constructor(
    @Inject(AssetsService) private readonly assetsService: AssetsService,
    @Inject(StorageService) private readonly storage: StorageService,
  ) {}

  @Get("assets")
  @ApiOperation({ summary: "当前用户已拥有的扭蛋资产" })
  @ApiOkResponse({ type: OwnedAssetDto, isArray: true })
  assets(@CurrentUserId() userId: string): Promise<OwnedAssetDto[]> {
    return this.assetsService.listOwned(userId);
  }

  @Get("entitlements")
  @ApiOperation({ summary: "当前用户已获得的授权资产" })
  @ApiOkResponse({ type: EntitlementDto, isArray: true })
  entitlements(@CurrentUserId() userId: string): Promise<EntitlementDto[]> {
    return this.assetsService.listEntitlements(userId);
  }

  @Get("entitlements/:id/download")
  @ApiOperation({ summary: "签名下载；缺 S3 密钥时 503 并列出环境变量名" })
  @ApiOkResponse({ type: EntitlementDownloadDto })
  download(
    @CurrentUserId() userId: string,
    @Param("id") entitlementId: string,
  ): Promise<EntitlementDownloadDto> {
    return this.storage.signEntitlementDownload(userId, entitlementId).then((signed) => ({
      entitlementId,
      url: signed.url,
      expiresAt: signed.expiresAt,
    }));
  }
}
