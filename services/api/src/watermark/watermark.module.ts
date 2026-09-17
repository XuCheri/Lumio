import { OwnWatermarkProductService } from "./own-watermark-product.service";
import { OwnWatermarkProductController } from "./own-watermark-product.controller";
import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { StorageModule } from "../storage/storage.module";
import {
  WatermarkDraftController,
  WatermarkUploadCapacity,
} from "./watermark-draft.controller";
import { WatermarkDraftService } from "./watermark-draft.service";
import { WatermarkReviewController } from "./watermark-review.controller";
import { WatermarkReviewService } from "./watermark-review.service";
import { WatermarkRenderService } from "./watermark-render.service";
import { WatermarkRenderController } from "./watermark-render.controller";
import {
  WatermarkWorkerController,
  WatermarkWorkerGuard,
} from "./watermark-worker.controller";

@Module({
  imports: [AuthModule, StorageModule],
  controllers: [
    OwnWatermarkProductController,
    WatermarkDraftController,
    WatermarkReviewController,
    WatermarkRenderController,
    WatermarkWorkerController,
  ],
  providers: [
    OwnWatermarkProductService,
    WatermarkDraftService,
    WatermarkUploadCapacity,
    WatermarkReviewService,
    WatermarkRenderService,
    WatermarkWorkerGuard,
  ],
  exports: [WatermarkReviewService, WatermarkRenderService],
})
export class WatermarkModule {}
