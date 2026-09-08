import { Controller, Get, Header, Inject, Module } from "@nestjs/common";
import { ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { CatalogModule } from "../catalog/catalog.module";
import { HomeAdsService } from "./home-ads.service";
import { PublicHomeAdsDto } from "./home-ads.dto";
@ApiTags("catalog")
@Controller("catalog/home-ads")
class HomeAdsPublicController {
  constructor(@Inject(HomeAdsService) private readonly ads: HomeAdsService) {}
  @Get()
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ type: PublicHomeAdsDto })
  list() {
    return this.ads.publicFeed();
  }
}
@Module({
  imports: [CatalogModule],
  providers: [HomeAdsService],
  controllers: [HomeAdsPublicController],
  exports: [HomeAdsService],
})
export class HomeAdsModule {}
