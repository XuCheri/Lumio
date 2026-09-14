import {
  Controller,
  Get,
  Header,
  Inject,
  Module,
  Param,
  StreamableFile,
} from "@nestjs/common";
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiParam,
  ApiTags,
} from "@nestjs/swagger";
import { CatalogModule } from "../catalog/catalog.module";
import { HomeAdImagesService } from "./home-ad-images.service";
import { StorageModule } from "../storage/storage.module";
import { HomeAdsService } from "./home-ads.service";
import { PublicHomeAdsDto } from "./home-ads.dto";
@ApiTags("catalog")
@Controller("catalog/home-ads")
class HomeAdsPublicController {
  constructor(@Inject(HomeAdsService) private readonly ads: HomeAdsService) {}
  @Get(":adId/images/:imageId")
  @Header("Cache-Control", "no-store")
  @Header("X-Content-Type-Options", "nosniff")
  @ApiParam({
    name: "adId",
    format: "uuid",
    description: "区分大小写，保持广告原有 UUID",
  })
  @ApiParam({ name: "imageId", format: "uuid", description: "小写 UUID" })
  @ApiNotFoundResponse({
    description:
      "图片未就绪、不是广告当前图片，或广告状态、排期、跳转目标不可见",
  })
  @ApiOkResponse({
    content: { "image/webp": { schema: { type: "string", format: "binary" } } },
  })
  async image(@Param("adId") adId: string, @Param("imageId") imageId: string) {
    return new StreamableFile(await this.ads.publicImage(adId, imageId), {
      type: "image/webp",
      disposition: 'inline; filename="home-ad.webp"',
    });
  }
  @Get()
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: PublicHomeAdsDto })
  list() {
    return this.ads.publicFeed();
  }
}
@Module({
  imports: [CatalogModule, StorageModule],
  providers: [HomeAdsService, HomeAdImagesService],
  controllers: [HomeAdsPublicController],
  exports: [HomeAdsService, HomeAdImagesService],
})
export class HomeAdsModule {}
