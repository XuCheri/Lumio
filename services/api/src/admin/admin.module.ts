import { WatermarkProductController } from "./watermark-product.controller";
import { WatermarkProductService } from "./watermark-product.service";
import { HomeAdsModule } from "../home-ads/home-ads.module";
import { HomeAdsController, HomeAdUploadCapacity } from "./home-ads.controller";
import { CustomerController } from "./customer.controller";
import { CustomerService } from "./customer.service";
import { AttributionController } from "./attribution.controller";
import { ArtworkController } from "./artwork.controller";
import { ArtworkService } from "./artwork.service";
import { AttributionService } from "./attribution.service";
import { Module } from "@nestjs/common";
import { AdminAuthController, AdminController } from "./admin.controller";
import {
  AdminOriginGuard,
  AdminRoleGuard,
  AdminSessionGuard,
} from "./admin.guard";
import { AdminService } from "./admin.service";
import { SupplyController } from "./supply.controller";
import { SupplyService } from "./supply.service";
import { CooperationController } from "./cooperation.controller";
import { CooperationService } from "./cooperation.service";
import {
  ArtworkMediaController,
  ArtworkUploadCapacity,
} from "./artwork-media.controller";
import { ArtworkMediaService } from "./artwork-media.service";
import { StorageModule } from "../storage/storage.module";
import { PoolDraftController } from "./pool-draft.controller";
import { PoolDraftService } from "./pool-draft.service";
import { PoolPublishingService } from "./pool-publishing.service";
import { WatermarkModule } from "../watermark/watermark.module";
import { AdminWatermarkReviewController } from "./watermark-review.controller";
import { AdminWatermarkRenderController } from "./watermark-render.controller";

@Module({
  imports: [StorageModule, HomeAdsModule, WatermarkModule],
  controllers: [
    WatermarkProductController,
    AdminWatermarkRenderController,
    AdminWatermarkReviewController,
    PoolDraftController,
    HomeAdsController,
    CustomerController,
    ArtworkMediaController,
    ArtworkController,
    AttributionController,
    AdminAuthController,
    AdminController,
    SupplyController,
    CooperationController,
  ],
  providers: [
    WatermarkProductService,
    HomeAdUploadCapacity,
    PoolPublishingService,
    PoolDraftService,
    CustomerService,
    ArtworkMediaService,
    ArtworkUploadCapacity,
    ArtworkService,
    AttributionService,
    AdminService,
    SupplyService,
    CooperationService,
    AdminSessionGuard,
    AdminRoleGuard,
    AdminOriginGuard,
  ],
  exports: [AdminService, AdminSessionGuard, AdminRoleGuard, AdminOriginGuard],
})
export class AdminModule {}
