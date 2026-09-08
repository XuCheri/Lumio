import {
  Controller,
  Get,
  Header,
  Inject,
  Param,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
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
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "按有效权益签名专属交付成品；不提供母版或未打码文件",
  })
  @ApiResponse({ status: 403, description: "权益已失效、到期或次数不足" })
  @ApiResponse({ status: 404, description: "无该权益或专属交付成品尚未就绪" })
  @ApiResponse({ status: 422, description: "该权益类型不支持文件下载" })
  @ApiResponse({ status: 503, description: "对象存储配置缺失" })
  @ApiOkResponse({ type: EntitlementDownloadDto })
  download(
    @CurrentUserId() userId: string,
    @Param("id") entitlementId: string,
  ): Promise<EntitlementDownloadDto> {
    return this.storage
      .signEntitlementDownload(userId, entitlementId)
      .then((signed) => ({
        entitlementId,
        url: signed.url,
        expiresAt: signed.expiresAt,
      }));
  }
}
